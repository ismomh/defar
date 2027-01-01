// Essai immédiat d'une règle (src/studio/essai-regle.js ; GET /api/regles/vocabulaire, POST /api/regles/essai et
// /api/regles/scenario) : les verdicts sont ceux du moteur de référence, et rien n'est écrit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { arbreDe, blocs, champDe, poserA, vierge } from '../src/studio/composeur-regle.js';
import { DemandeInvalide } from '../src/studio/creation-ecran.js';
import { essayerRegle, scenarioDUneRegle, vocabulaireDeRegle } from '../src/studio/essai-regle.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOGUE = join(racine, 'examples', 'catalogue');
const espaceDe = (projet) => ouvrirEspace(join(racine, 'examples', projet), { catalogue: CATALOGUE });
const salles = espaceDe('gestion-salles');
const ICI = { module: 'reservations', entite: 'Reservation' };
const essayer = (arbre, plus = {}, espace = salles) => essayerRegle(espace, { ...ICI, arbre, ...plus }, { catalogue: CATALOGUE });
const CAPACITE = { or: [{ '!': [{ var: 'participants' }] }, { '!': [{ var: 'salle.capacite' }] }, { '<=': [{ var: 'participants' }, { var: 'salle.capacite' }] }] };

test('le vocabulaire suit les relations, dit les valeurs d\'une liste, les règles et les rôles', () => {
  const v = vocabulaireDeRegle(salles, ICI);
  assert.equal(v.objet, 'reservations:Reservation');
  assert.equal(champDe(v, v.objet, 'salle.capacite').label, 'Salle › Capacité');
  assert.ok(champDe(v, v.objet, 'statut').valeurs.some((x) => x.code === 'BROUILLON'));
  assert.equal(champDe(v, v.objet, 'demandeur').cible, v.personnes);
  assert.ok(v.regles.some((r) => r.ref === 'currentUser'));
  assert.ok(v.roles.length);
  assert.throws(() => vocabulaireDeRegle(salles, { module: 'reservations', entite: 'Rien' }), DemandeInvalide);
  assert.throws(() => vocabulaireDeRegle(salles, { module: '../x', entite: 'Salle' }), DemandeInvalide);
});

test('chaque enregistrement est jugé, et chaque ligne dit sa valeur pour l\'essai choisi', async () => {
  const avant = JSON.stringify([...salles.fichiers]);
  const r = await essayer(arbreDe(CAPACITE, 'condition'), { usage: 'validation' });
  assert.ok(r.valide && r.verdicts.length > 1);
  assert.ok(r.verdicts.every((v) => v.verdict === true), JSON.stringify(r.verdicts));
  assert.ok(r.signaux.some((s) => s.code === 'tous-vrais'));
  assert.match(r.phrase, /Participants ne dépasse pas Salle › Capacité/);
  const compare = blocs(arbreDe(CAPACITE, 'condition')).find((b) => b.n.c === 'compare');
  assert.equal(r.choisi.blocs[compare.chemin].vrai, true);
  assert.match(r.choisi.blocs[`${compare.chemin}/b`].texte, /^\d+$/);
  assert.equal(JSON.stringify([...salles.fichiers]), avant);
  // « Et si… » : une valeur changée ne vaut que pour l'essai choisi, et ce qui change le verdict le change vraiment.
  const b = r.choisi.bascules.find((x) => x.champ === 'participants');
  assert.equal(b.verdict, false);
  const si = await essayer(arbreDe(CAPACITE, 'condition'), { modifs: { participants: b.brut } });
  assert.deepEqual(si.verdicts.map((v) => v.verdict), si.verdicts.map((v) => v.id !== r.choisi.id));
  const moins = await essayer(arbreDe(CAPACITE, 'condition'), { modifs: { participants: b.brut - 1 } });
  assert.ok(moins.verdicts.every((v) => v.verdict));
});

test('une ligne incomplète ne compte pas, une règle vide attend, une valeur se calcule', async () => {
  const arbre = arbreDe({ '>': [{ var: 'participants' }, 0] }, 'condition');
  const troue = { ...arbre, lignes: [...arbre.lignes, { c: 'compare', op: '==', a: { v: 'champ', chemin: 'statut' }, b: { v: 'trou' } }] };
  const r = await essayer(troue);
  assert.ok(r.verdicts.every((v) => v.verdict === true));
  assert.ok(r.signaux.some((s) => s.code === 'incomplet'));
  const vide = await essayer(vierge('condition'));
  assert.equal(vide.phrase, null);
  assert.ok(vide.verdicts.every((v) => v.verdict === null && v.texte === 'à compléter'));
  const calcul = await essayer(arbreDe({ '*': [{ var: 'participants' }, 2] }, 'valeur'));
  assert.match(calcul.verdicts[0].texte, /^\d+$/);
  const selon = await essayer(poserA(arbreDe({ if: [{ '>': [{ var: 'participants' }, 5] }, 'Grande', 'Petite'] }, 'valeur'), '/cas/0/alors', { v: 'constante', valeur: 'Très grande' }));
  assert.ok(selon.verdicts.every((v) => ['Très grande', 'Petite'].includes(v.texte)));
});

test('demandes illisibles et filtres que la base ne saurait pas exécuter', async () => {
  await assert.rejects(essayer({ c: 'groupe' }), DemandeInvalide);
  await assert.rejects(essayer({ c: 'compare', op: 'eval', a: { v: 'fonction' }, b: {} }), DemandeInvalide);
  await assert.rejects(essayer(vierge('condition'), { entite: 'Rien' }), DemandeInvalide);
  const r = await essayer(arbreDe({ '>': [{ '*': [{ var: 'participants' }, 2] }, 3] }, 'condition'), { usage: 'filter' });
  assert.ok(r.signaux.some((s) => s.code === 'filtre'));
});

test('« en faire un scénario » joue la création pour de bon, avec la règle enregistrée', async () => {
  const r = await essayer(arbreDe(CAPACITE, 'condition'));
  const trop = await scenarioDUneRegle(salles, { ...ICI, enregistrement: r.choisi.id, modifs: { participants: 5000 }, regle: 'capaciteSalle' }, { catalogue: CATALOGUE });
  assert.equal(trop.etape.create, 'Reservation');
  assert.equal(trop.etape.with.participants, 5000);
  assert.ok(trop.etape.expect.refused, JSON.stringify(trop));
  assert.ok(trop.refus);
  assert.doesNotMatch(JSON.stringify(trop.etape), new RegExp(r.choisi.id));
});

test('toutes les règles à expression des exemples s\'essaient', async () => {
  for (const projet of ['gestion-salles', 'conges', 'suivi-achats']) {
    const espace = espaceDe(projet);
    for (const [f, doc] of espace.fichiers) {
      const m = /^modules\/([^/]+)\/features\/[^/]+\/rules\.json$/.exec(f);
      for (const [nom, regle] of (m && Object.entries(doc.rules)) || []) {
        if (regle.expr === undefined || !regle.entity || regle.params) continue;
        const r = await essayerRegle(espace, { module: m[1], entite: regle.entity, usage: regle.usage, arbre: arbreDe(regle.expr, regle.usage === 'computation' ? 'valeur' : 'condition') }, { catalogue: CATALOGUE });
        assert.equal(r.valide, true, `${projet} ${nom}`);
        assert.ok(!r.signaux.some((s) => ['echec', 'filtre', 'incomplet'].includes(s.code)), `${projet} ${nom} : ${JSON.stringify(r.signaux)}`);
      }
    }
  }
});

const vehicules = espaceDe('epreuve-regles');
const REGLES = JSON.parse(vehicules.lire?.('modules/vehicules/features/reserver-vehicule/rules.json') ?? readFileSync(join(racine, 'examples/epreuve-regles/modules/vehicules/features/reserver-vehicule/rules.json'), 'utf8')).rules;
const RESERVATION = { module: 'vehicules', entite: 'Reservation' };

test('une règle qui regarde les autres fiches s\'essaie : « Et si… » la rejuge, et la fiche changée se voit des autres', async () => {
  const voc = vocabulaireDeRegle(vehicules, RESERVATION);
  assert.ok(['vehicules:Reservation', 'vehicules:JourFerie'].every((x) => voc.mesurables.includes(x)));
  assert.ok(vocabulaireDeRegle(espaceDe('conges'), { module: 'conges', entite: 'DemandeConge' }).mesurables.includes('rh-socle:Agent'));
  const arbre = arbreDe(REGLES.vehiculeLibre.expr, 'condition');
  const r = await essayer(arbre, { ...RESERVATION, usage: 'validation' }, vehicules);
  assert.ok(r.verdicts.length === 2 && r.verdicts.every((v) => v.verdict), JSON.stringify(r.verdicts));
  assert.match(r.phrase, /nombre de « Réservations » où ce n'est pas la fiche jugée et Véhicule est Véhicule de la fiche jugée/);
  assert.ok(['debut', 'fin', 'vehicule'].every((n) => r.choisi.si.some((x) => x.nom === n)));
  const mesure = blocs(arbre).find((b) => b.n.v === 'autres');
  assert.equal(r.choisi.blocs[mesure.chemin].texte, '0');
  // La fiche choisie prend le véhicule et les jours de l'autre : les deux se gênent, et les deux verdicts le disent.
  const autre = (await essayer(arbre, { ...RESERVATION, enregistrement: r.verdicts.find((v) => v.id !== r.choisi.id).id }, vehicules)).choisi.si;
  const modifs = Object.fromEntries(['debut', 'fin', 'vehicule'].map((n) => [n, autre.find((x) => x.nom === n).valeur]));
  const si = await essayer(arbre, { ...RESERVATION, modifs }, vehicules);
  assert.deepEqual(si.verdicts.map((v) => v.verdict), [false, false]);
  // L'essai n'a rien laissé derrière lui.
  assert.ok((await essayer(arbre, RESERVATION, vehicules)).verdicts.every((v) => v.verdict));
});

test('les autres mots s\'essaient et se disent en phrase', async () => {
  for (const nom of Object.keys(REGLES)) {
    const r = await essayer(arbreDe(REGLES[nom].expr, 'condition'), { ...RESERVATION, usage: REGLES[nom].usage }, vehicules);
    assert.ok(r.verdicts.every((v) => v.verdict !== null), `${nom} : ${JSON.stringify(r.verdicts)}`);
    assert.doesNotMatch(r.phrase, /ne sait pas/, nom);
  }
});
