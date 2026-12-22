// Descripteurs de références du journal des modifications (docs/conception-journal-probant.md, section 7 ;
// REFERENCES_NOYAU de src/references.js) : un renommage suit l'entité, l'attribut, le rôle, le code et la transition que
// cite un constat changes, et le droit history d'un rôle.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appliquerOperations } from '../src/edition.js';
import { ouvrirEspace } from '../src/espace.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const espace = ouvrirEspace(join(racine, 'examples/epreuve-cloisonnement'), { catalogue: join(racine, 'examples/catalogue') });
/** Fichier de scénarios d'une fonctionnalité après un renommage. */
const apres = (fonctionnalite, operation) => {
  const { espace: e } = appliquerOperations(espace, [{ op: 'renommer', module: 'acces', ...operation }]);
  return { e, texte: JSON.stringify(e.fichiers.get(`modules/acces/features/${fonctionnalite}/scenarios.json`)) };
};

describe('références du journal des modifications', () => {
  test('entité contenue et droit de lire', () => {
    const { texte } = apres('demander-materiel', { genre: 'entite', ancien: 'LigneMateriel', nouveau: 'Article' });
    assert.match(texte, /"kind":"created","entity":"Article"/);
    assert.equal(texte.includes('LigneMateriel'), false);
    const { e } = apres('gerer-equipements', { genre: 'entite', ancien: 'Equipement', nouveau: 'Appareil' });
    assert.equal(e.fichiers.get('modules/acces/roles.json').roles['controleur-materiel'].entities.Appareil.history, true);
  });

  test('attribut, rôle et transition', () => {
    assert.match(apres('gerer-equipements', { genre: 'membre', entite: 'Equipement', ancien: 'libelle', nouveau: 'designation' }).texte, /"values":\{"designation":\{"before":"Échele"/);
    assert.match(apres('demander-materiel', { genre: 'membre', entite: 'DemandeMateriel', ancien: 'objet', nouveau: 'intitule' }).texte, /"intitule":\{"concealed":true\}/);
    const role = apres('gerer-equipements', { genre: 'role', ancien: 'gestionnaire-materiel', nouveau: 'gestionnaire-des-moyens' }).texte;
    assert.match(role, /"roles":\["acces:gestionnaire-des-moyens"\]/);
    assert.equal(role.includes('gestionnaire-materiel'), false);
    assert.match(apres('gerer-equipements', { genre: 'transition', entite: 'Equipement', ancien: 'expedier', nouveau: 'envoyer' }).texte, /"kind":"updated","transition":"envoyer"/);
  });
});
