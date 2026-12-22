// En-tête déclaré d'une fiche (docs/conception-en-tete-de-fiche.md) : schéma, validateur, résolution, renommage,
// comparaison, édition et maquette, sur des copies modifiées de suivi-achats.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { renommerDansEspace } from '../src/references.js';
import { creerAjv, valider } from '../src/schemas.js';

const chemin = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const CATALOGUE = chemin('examples/catalogue');
const ECRAN = 'modules/achats/features/demander-achat/screens/demande-detail.json';
const achats = await chargerProjet(chemin('examples/suivi-achats'), { catalogue: CATALOGUE });
const documentDe = (p, id = 'demande-detail', f = 'demander-achat') => p.modules.get('achats').features.get(f).screens.get(id).document;
const avec = (header) => {
  const projet = structuredClone(achats);
  documentDe(projet).header = header;
  return projet;
};
const anomalies = (projet) => verifierProjet(projet).anomalies.map((a) => [a.code, a.fichier, a.chemin]);

test('schéma : quatre parties, bornées et non vides', () => {
  const ajv = creerAjv();
  const erreurs = (header) => valider(ajv, 'screen', documentDe(avec(header))).erreurs?.length ?? 0;
  assert.equal(erreurs({ reference: 'objet', subtitle: ['demandeur.structure'], values: ['total'], marks: ['urgent'] }), 0);
  for (const header of [{}, { values: [] }, { values: ['a', 'b', 'c', 'd', 'e'] }, { marks: ['a', 'b', 'c', 'd'] }, { values: ['total', 'total'] }, { reference: ['objet'] }, { titre: 'objet' }]) {
    assert.notEqual(erreurs(header), 0, JSON.stringify(header));
  }
});

describe('validateur', () => {
  test("l'en-tête de l'exemple est juste", () => assert.deepEqual(anomalies(achats), []));

  test('chemin inconnu, valeur qui ne se lit pas en une ligne, marque qui n\'est pas un oui ou non', () => {
    const cas = [
      [{ reference: 'inconnu' }, 'reference-inconnue', '/header/reference'],
      [{ subtitle: ['demandeur.inconnu'] }, 'reference-inconnue', '/header/subtitle/0'],
      [{ values: ['total', 'devis'] }, 'en-tete-incompatible', '/header/values/1'],
      [{ values: ['justification'] }, 'en-tete-incompatible', '/header/values/0'],
      [{ values: ['lignes'] }, 'en-tete-incompatible', '/header/values/0'],
      [{ marks: ['urgence'] }, 'en-tete-incompatible', '/header/marks/0'],
    ];
    for (const [header, code, ou] of cas) assert.deepEqual(anomalies(avec(header)), [[code, ECRAN, ou]], JSON.stringify(header));
  });

  test("un en-tête n'a de place que sur une fiche", () => {
    const projet = structuredClone(achats);
    documentDe(projet, 'commande-list', 'traiter-commandes').header = { values: ['total'] };
    assert.deepEqual(anomalies(projet).map(([code]) => code), ['en-tete-sans-fiche']);
  });
});

test('le modèle résolu porte l\'en-tête tel qu\'écrit', () => {
  const { modele } = resoudreProjet(achats);
  assert.deepEqual(modele.screens['achats:demande-detail'].header, documentDe(achats).header);
  assert.equal('header' in JSON.parse(JSON.stringify(modele.screens['achats:commande-list'])), false);
});

const ouvrir = () => ouvrirEspace(chemin('examples/suivi-achats'), { catalogue: CATALOGUE });

test('un renommage suit chaque partie, à travers une relation comprise', () => {
  const espace = ouvrir();
  renommerDansEspace(espace, { genre: 'membre', module: 'achats', entite: 'DemandeAchat', ancien: 'demandeur', nouveau: 'auteur' });
  assert.deepEqual(espace.fichiers.get(ECRAN).header.subtitle, ['auteur', 'auteur.structure', 'categorie']);
});

test('modifierEcran écrit et retire l\'en-tête, et la comparaison le dit par les libellés', () => {
  const avant = ouvrir();
  const changer = (header) => appliquerOperations(avant, [{ op: 'modifierEcran', module: 'achats', ecran: 'demande-detail', changements: { header } }]).espace;
  const resume = comparer(avant, changer({ values: ['total'] })).map((c) => c.resume).join('\n');
  assert.match(resume, /valeurs mises en avant/);
  assert.match(resume, /sous-titre de l'en-tête/);
  assert.doesNotMatch(resume, /dateBesoin/);
  assert.equal('header' in changer(null).fichiers.get(ECRAN), false);
});
