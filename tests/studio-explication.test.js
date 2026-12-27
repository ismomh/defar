// « Expliquer un droit » (maquette UX-B, docs/design/maquettes/UX-A-B-C-L5 ; docs/studio.md, « Expliquer un droit ») :
// le raisonnement étape par étape tombe toujours sur la réponse du moteur de référence, pour chaque personne, objet,
// action et enregistrement des projets d'exemple ; réponses connues, états particuliers, route.
// Les parcours : clients/studio/e2e/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { contexteDExecution } from '../src/studio/apercu.js';
import { expliquerDroit } from '../src/studio/explication.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-explication-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (projet, nom = projet) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', projet), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
async function explicateur(projet) {
  const espace = ouvrirEspace(join(racine, 'examples', projet), { catalogue: CATALOGUE });
  const contexte = await contexteDExecution(espace, CATALOGUE);
  return (demande) => expliquerDroit(contexte, espace, demande);
}

for (const projet of ['epreuve-cloisonnement', 'conges', 'gestion-salles', 'suivi-achats']) {
  test(`${projet} : chaque explication mène à la réponse du moteur`, async () => {
    const expliquer = await explicateur(projet);
    const { choix } = expliquer({});
    let n = 0;
    for (const { id: persona } of choix.personas) {
      for (const { ref: entite } of choix.entites) {
        const c = expliquer({ persona, entite }).choix;
        for (const { id: action } of c.actions) {
          for (const enregistrement of action === 'creer' ? [null] : c.enregistrements.slice(0, 6).map((r) => r.id)) {
            const x = expliquer({ persona, entite, action, enregistrement });
            if (x.vide) continue;
            n += 1;
            // Sans étapes, le raisonnement n'a pas retrouvé la réponse du moteur (explication.js).
            assert.ok(x.etapes.length, `${x.question} ${x.reponse}`);
            const bloquantes = x.etapes.filter((e) => e.etat === 'non' || e.etat === 'inconnu');
            assert.equal(x.reponse === 'oui', bloquantes.length === 0, x.question);
          }
        }
      }
    }
    assert.ok(n > 100, `${n} explications`);
  });
}

test('une structure hors de portée, le remède et ceux qui peuvent', async () => {
  const expliquer = await explicateur('epreuve-cloisonnement');
  const entite = expliquer({}).choix.entites.find((e) => e.label === 'Équipement').ref;
  const radio = expliquer({ persona: 'yann', entite }).choix.enregistrements.find((r) => r.label === 'Radio portative');
  const x = expliquer({ persona: 'yann', entite, action: 'modifier', enregistrement: radio.id });
  assert.equal(x.reponse, 'non');
  assert.equal(x.etapes.find((e) => e.etat === 'non').cle, 'portee');
  assert.ok(x.etapes.slice(3).every((e) => e.etat === 'non-examine'));
  assert.equal(x.remede.role.element.sorte, 'role');
  assert.deepEqual(x.qui.map((p) => p.id), ['zoe']);
  assert.equal(x.arbre.find((s) => s.enregistrement).label, 'Antenne sécurité du site Sud');
  assert.equal(expliquer({ persona: 'zoe', entite, action: 'modifier', enregistrement: radio.id }).reponse, 'oui');
});

test('l\'adresse garde la question, et un rôle choisit une personne qui le porte', async () => {
  const e = { sorte: 'explication', role: 'acces:gestionnaire', objet: 'acces:Equipement', action: 'lire' };
  assert.deepEqual(elementDeLAdresse(adresseDe(e)), e);
  const expliquer = await explicateur('conges');
  const { choix } = expliquer({});
  assert.ok(choix.personas.length && choix.entites.length);
  // Un choix disparu (enregistrement supprimé, personne retirée) prend le premier possible.
  assert.equal(expliquer({ persona: 'disparu', entite: 'x:Y', action: 'z' }).demande.persona, choix.personas[0].id);
});

test('la route : réponse, modèle invalide, jeu d\'essai absent', async () => {
  const lire = async (dossier, question = '') => {
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
    try {
      const r = await fetch(`${studio.base}/api/modele/explication${question}`, { headers: { 'x-defar-jeton': studio.jeton } });
      assert.equal(r.status, 200);
      return await r.json();
    } finally { await studio.fermer(); }
  };
  const x = await lire(copie('epreuve-cloisonnement', 'route'), '?personne=yann&action=creer');
  assert.equal(x.demande.persona, 'yann');
  assert.equal(x.demande.action, 'creer');
  const casse = copie('gestion-salles', 'casse');
  const f = join(casse, 'modules/reservations/roles.json');
  writeFileSync(f, readFileSync(f, 'utf8').replace(/"features": \[/, '"features": ["inconnue", '));
  const y = await lire(casse);
  assert.equal(y.indisponible, 'modele');
  assert.ok(y.erreurs > 0);
  const sans = copie('gestion-salles', 'sans');
  rmSync(join(sans, 'trial.json'), { force: true });
  for (const f of readdirSync(sans, { recursive: true })) if (f.endsWith('scenarios.json')) rmSync(join(sans, f));
  assert.equal((await lire(sans)).indisponible, 'essai');
});

