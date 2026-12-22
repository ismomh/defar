// Répétition fictive du temps 1 du pilote (examples/pilote-formulaires, docs/pilote-temps-1.md) : le projet reste
// valide, ses scénarios passent, le patron commun ne dérive pas ; et le contrôle local d'un annuaire
// (scripts/verifier-annuaire.mjs) trouve ce qu'il doit trouver sans jamais citer une valeur.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validerProjet } from '../src/validateur.js';
import { verifierAnnuaire, compteRendu, COLONNES } from '../scripts/verifier-annuaire.mjs';

const racine = fileURLToPath(new URL('..', import.meta.url));
const projet = join(racine, 'examples/pilote-formulaires');
const catalogue = join(racine, 'examples/catalogue');
const lireJson = (chemin) => JSON.parse(readFileSync(join(projet, chemin), 'utf8'));
const MODULE = 'modules/formulaires';
const FORMULAIRES = ['SituationFamille', 'DemandeTitresTransport', 'NiveauAcces'];

describe('pilote-formulaires', () => {
  test('valide ; seul avertissement : F1, sans validation, n\'atteint pas l\'état commun VALIDEE', async () => {
    const { anomalies } = await validerProjet(projet, { catalogue });
    assert.deepEqual(anomalies.map((a) => a.code), ['etat-inatteignable']);
  });

  test('les scénarios passent sur la référence', () => {
    const r = spawnSync(process.execPath, ['bin/scenarios.js', projet, '--catalogue', catalogue], { cwd: racine, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });

  test('les membres communs sont déclarés à l\'identique dans les trois formulaires', () => {
    const { entities } = lireJson(`${MODULE}/domain.json`);
    const communs = {
      attributes: ['statut', 'dateSoumission', 'motif', 'piece', 'motifRefus', 'observations', 'dateTraitement'],
      relations: ['demandeur', 'agentTraitant'],
    };
    for (const [sorte, noms] of Object.entries(communs)) {
      for (const nom of noms) {
        for (const f of FORMULAIRES.slice(1)) assert.deepEqual(entities[f][sorte][nom], entities[FORMULAIRES[0]][sorte][nom], `${f}.${nom}`);
      }
    }
  });
});

describe('dossier de départ de l\'analyste (pilote/)', () => {
  test('le projet est valide, sans avertissement, et ne contient ni objet, ni fonctionnalité', async () => {
    const depart = join(racine, 'pilote/projet');
    const { anomalies } = await validerProjet(depart, { catalogue });
    assert.deepEqual(anomalies, []);
    const lire = (f) => JSON.parse(readFileSync(join(depart, MODULE, f), 'utf8'));
    assert.deepEqual(lire('domain.json').entities, {});
    assert.deepEqual(lire('module.json').features, []);
  });
});

describe('contrôle local d\'un annuaire', () => {
  const imports = join(projet, MODULE, 'imports');
  const csv = (sorte, ...lignes) => Buffer.from([COLONNES[sorte], ...lignes].map((l) => l.join(';')).join('\n'));
  const S = [['DG', 'Direction', 'Direction', '', 'X-TETE'], ['X-SITE', 'Un site', 'Site', 'DG', 'X-CHEF'], ['X-ANT', 'Une antenne', 'Antenne', 'X-SITE', '']];
  const A = [['X-TETE', 'Nom-un', '', 'DG', 'Tête', '', '01/02/2010', ''], ['X-CHEF', 'Nom-deux', '', 'X-SITE', 'Chef', '', '01/02/2010', ''], ['X-AG', 'Nom-trois', '', 'X-ANT', 'Agent', '', '01/02/2010', '']];
  const verifier = (s, a) => {
    const bilan = verifierAnnuaire(csv('structures', ...s), csv('agents', ...a));
    const texte = compteRendu(bilan);
    for (const valeur of [...s, ...a].flat().filter((v) => /^X-|^Nom-|^Une? /.test(v))) assert.ok(!texte.includes(valeur), `valeur citée : ${valeur}`);
    return bilan;
  };
  const trouve = (liste, motif) => liste.find((x) => motif.test(x.texte))?.lignes;

  test('ses colonnes sont celles des reprises du projet', () => {
    const { imports: reprises } = lireJson(`${MODULE}/imports.json`);
    for (const sorte of ['structures', 'agents']) assert.deepEqual(COLONNES[sorte], Object.keys(reprises[sorte].columns));
  });

  test('un annuaire conforme : rien à corriger, seule la tête n\'a pas de responsable', () => {
    const b = verifier(S, A);
    assert.deepEqual(b.bloquants, []);
    assert.deepEqual(trouve(b.aRegarder, /aucun responsable au-dessus/), [2]);
    assert.deepEqual(trouve(b.aRegarder, /Structure sans responsable/), [4]);
    assert.equal(b.aRegarder.length, 2);
  });

  test('l\'antenne hors de son site, le second niveau sous un site et la seconde racine sont signalés', () => {
    const b = verifier([...S, ['X-HORS', 'Une autre', 'Antenne', 'DG', ''], ['X-SOUS', 'Une unité', 'Unité', 'X-ANT', ''], ['X-SEULE', 'Une racine', 'Service', '', '']], A);
    assert.deepEqual(trouve(b.aRegarder, /ne dépend d'aucun site/), [5]);
    assert.deepEqual(trouve(b.aRegarder, /plus d'un niveau sous son site/), [6]);
    assert.deepEqual(trouve(b.aRegarder, /sans parente/), [2, 7]);
  });

  test('boucle, références inconnues, doublon et date fausse sont à corriger', () => {
    const b = verifier(
      [...S, ['X-B1', 'Une boucle', 'Service', 'X-B2', ''], ['X-B2', 'Une boucle', 'Service', 'X-B1', ''], ['X-P', 'Une perdue', 'Service', 'X-ABSENTE', 'X-INCONNU']],
      [...A, ['X-AG', 'Nom-trois', '', 'X-SITE', 'Agent', '', '2010-02-01', ''], ['X-Z', 'Nom-quatre', '', 'X-ABSENTE', '', '', '', '']]);
    assert.deepEqual(trouve(b.bloquants, /boucle/), [5, 6]);
    assert.deepEqual(trouve(b.bloquants, /parente n'est pas/), [7]);
    assert.deepEqual(trouve(b.bloquants, /responsable n'est pas/), [7]);
    assert.deepEqual(trouve(b.bloquants, /un rattachement/), [5]);
    assert.deepEqual(trouve(b.bloquants, /date illisible/), [5]);
    assert.deepEqual(trouve(b.bloquants, /Agents : la structure n'est pas/), [6]);
  });

  test('un fichier sans en-tête est refusé sans citer sa première ligne', () => {
    const sans = Buffer.from('X-AG;X-AG;Nom-un;DG;a;b;c;d\n');
    assert.throws(() => verifierAnnuaire(csv('structures', ...S), sans), (e) => !/X-AG|Nom-un/.test(e.message));
  });

  test('en ligne de commande, sur les fichiers fictifs du projet', () => {
    const r = spawnSync(process.execPath, ['scripts/verifier-annuaire.mjs', join(imports, 'structures-2.csv'), join(imports, 'agents.csv')], { cwd: racine, encoding: 'utf8' });
    assert.equal(r.status, 1, r.stdout + r.stderr); // la DG n'est pas dans ce fichier : le jeu d'essai la porte déjà
    assert.match(r.stdout, /la structure parente n'est pas dans le fichier : 1/);
    assert.doesNotMatch(r.stdout, /Personne|SITE-EST|E-1/);
  });
});
