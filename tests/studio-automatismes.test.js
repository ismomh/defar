// Vue « Automatismes » du studio (maquette UX-L5, docs/design/maquettes/UX-A-B-C-L5 ; docs/studio.md,
// « Automatismes ») : fiches d'un traitement, d'un service, d'un numéro et d'une réaction, essai à une date, choix de
// création. Les parcours : clients/studio/e2e/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { exemplesDuFormat } from '../src/studio/fiche-automatisme.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const M = 'fournitures';

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-automatismes-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (projet, nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', projet), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const avecStudio = async (dossier, f) => {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
  try {
    await f(async (chemin) => {
      const r = await fetch(`${studio.base}${chemin}`, { headers: { 'x-defar-jeton': studio.jeton } });
      return { status: r.status, corps: await r.json() };
    });
  } finally { await studio.fermer(); }
};
const element = (e) => `/api/modele/element?${new URLSearchParams(e)}`;

test('adresses : numéro, réaction et page d\'ajout, dans les deux sens', () => {
  for (const e of [
    { sorte: 'numero', module: M, entite: 'Demande', nom: 'numero' },
    { sorte: 'reaction', module: M, fonctionnalite: 'commander', nom: 'prevenir' },
    { sorte: 'nouvelAutomatisme', module: M },
    { sorte: 'nouvelAutomatisme' },
  ]) assert.deepEqual({ ...elementDeLAdresse(adresseDe(e)) }, e, adresseDe(e));
});

test('un modèle de numéro : ce qu\'il donne, ou ce qui ne va pas, sans vocabulaire technique', () => {
  assert.deepEqual(exemplesDuFormat('DF-{year}-{month}-{n:4}').exemples.map((x) => x.numero), ['DF-2027-01-0001', 'DF-2027-01-0002', 'DF-2027-02-0001', 'DF-2028-01-0001']);
  for (const [format, attendu] of [['DF', /manque le compteur/], ['{month}-{n}', /Le mois demande l'année/], ['{jour}-{n}', /« \{jour\} » n'est pas reconnu/], ['{n}-{n}', /plusieurs fois/], ['{n:40}', /1 à 12 chiffres/], ['', /Écrivez/]]) {
    assert.match(exemplesDuFormat(format).probleme, attendu, format);
  }
});

test('fiches et essai des projets d\'épreuve', async () => {
  await avecStudio(copie('epreuve-primitives', 'lecture'), async (lire) => {
    const { corps: rappel } = await lire(element({ sorte: 'automatisme', module: M, fonctionnalite: 'commander-fournitures', nom: 'rappel' }));
    assert.deepEqual(rappel.traitement.horaire, { weekly: { day: 'monday', at: '08:00' } });
    assert.deepEqual(rappel.traitement.reactions.map((r) => r.id), ['rappeler-acheteur']);
    assert.deepEqual(rappel.traitement.messages, ['rappel-hebdomadaire']);
    const { corps: service } = await lire(element({ sorte: 'automatisme', module: M, fonctionnalite: 'commander-fournitures', nom: 'fournisseur' }));
    assert.equal(service.service.appels.length, 1);
    assert.deepEqual(service.service.appels[0].echec.map((r) => r.sorte), ['message', 'transition']);
    const { corps: reaction } = await lire(element({ sorte: 'reaction', module: M, fonctionnalite: 'commander-fournitures', nom: 'rappeler-acheteur' }));
    assert.equal(reaction.message.nom, 'rappel-hebdomadaire');
    assert.match(reaction.declencheurs[0].label, /traitement/);
    // L'essai à une date : le brouillon dont la date de besoin est passée ce jour-là, puis aucun avant elle.
    const essai = async (fonctionnalite, nom, date) => (await lire(`/api/automatismes/essai?${new URLSearchParams({ module: M, fonctionnalite, nom, ...(date ? { date } : {}) })}`)).corps;
    const tard = await essai('demander-fournitures', 'classement', '2030-01-01');
    assert.ok(tard.retenus.total > 0);
    assert.equal(tard.passages.length, 3);
    assert.equal((await essai('demander-fournitures', 'classement', '2020-01-01')).retenus.total, 0);
    const lundi = await essai('commander-fournitures', 'rappel', '2027-03-02');
    assert.match(lundi.passage, /^lundi 8 mars 2027, 8 h$/);
    assert.equal(lundi.retenus, null);
    assert.equal((await lire(`/api/automatismes/essai?module=${M}&fonctionnalite=commander-fournitures&nom=rappel&date=demain`)).status, 400);
    assert.equal((await lire(`/api/automatismes/essai?module=${M}&nom=inconnu`)).status, 404);
  });
  await avecStudio(copie('epreuve-documents', 'numeros'), async (lire) => {
    const { corps: index } = await lire('/api/modele/index');
    const m = index.modules.find((x) => x.numeros);
    assert.deepEqual(m.numeros.map((n) => n.nom), ['inventaire', 'numero']);
    const { corps: fiche } = await lire(element({ sorte: 'numero', module: m.nom, entite: 'DemandeSortie', nom: 'numero' }));
    assert.deepEqual(fiche.attributions.map((t) => t.id), ['soumettre']);
    assert.match(fiche.phrase, /à la fin de « Soumettre »/);
    assert.equal((await lire(element({ sorte: 'numero', module: m.nom, entite: 'DemandeSortie', nom: 'objet' }))).status, 404);
  });
});

