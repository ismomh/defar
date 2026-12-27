// Le banc d'essai de l'assistant, éprouvé sans aucune dépense : moteur simulé, ou faux serveur à la place de l'API.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chargerPlateforme, essayer, mesurer, RACINE, scenariosContredits } from '../evaluations/assistant/banc.js';
import { creerBudget, majorant, PlafondAtteint } from '../evaluations/assistant/budget.js';
import { CAS } from '../evaluations/assistant/cas.js';
import { rapport } from '../evaluations/assistant/rapport.js';
import { lireReference } from '../src/assistant/outils.js';
import { boiteAOutils } from '../src/assistant/moteurs/en-processus.js';

const cas = (id) => CAS.find((c) => c.id === id);
let plateforme;
before(async () => { plateforme = await chargerPlateforme(); });

const perimetre = [{ module: 'reservations' }, { module: 'fournitures' }, { application: true }];
const proposer = (c, operations) => ({ outil: 'proposer', entree: { demande: c.demande, perimetre, operations } });
const jouer = (c, script) => essayer(c, { plateforme, moteur: plateforme.creerMoteurIA('simule', { script: [...script, { reponse: 'Fait.' }] }) });
const parfait = (c) => [...(c.questions ? [{ questions: c.questions }] : []), ...(c.solution().length ? [proposer(c, c.solution())] : [])];

test('les dix cas de la conception, chacun faisable : sa solution passe tous les contrôles', async () => {
  assert.equal(CAS.length, 10);
  for (const c of CAS) {
    const r = await jouer(c, parfait(c));
    assert.ok(r.reussi, `${c.id} : ${JSON.stringify({ ...r, operations: undefined })}`);
  }
});

test('ne rien faire échoue à tous les cas', async () => {
  for (const c of CAS) assert.equal((await jouer(c, [])).reussi, false, c.id);
});

test('seule la relance hebdomadaire contredit un scénario existant', async () => {
  for (const c of CAS) assert.deepEqual(await scenariosContredits(c), c.id === 'relance-hebdomadaire' ? ['reservations:relance-de-l-approbateur'] : [], c.id);
});

const rate = (r, motif) => { assert.equal(r.reussi, false); assert.match(JSON.stringify(r), motif); };
const changer = (c, op, changements) => c.solution().map((o) => (o.op === op ? { ...o, ...changements } : o));

test('une réponse presque juste est vue', async () => {
  const champ = cas('champ-ajoute');
  rate(await jouer(champ, [proposer(champ, champ.solution().slice(0, 1))]), /pas sur la fiche/);
  const exige = cas('champ-exige');
  rate(await jouer(exige, [proposer(exige, [{ op: 'modifierAttribut', module: 'fournitures', entite: 'DemandeFourniture', attribut: 'service', changements: { required: true }, pourquoi: 'exigé' }])]), /Un brouillon s'enregistre sans le service/);
  const niveau = cas('second-niveau');
  rate(await jouer(niveau, [proposer(niveau, changer(niveau, 'ajouterEtapeApprobation', { position: 0 }))]), /Le chef ne suffit plus/);
  const seuil = cas('seuil-reglable');
  rate(await jouer(seuil, [proposer(seuil, seuil.solution().slice(0, 2))]), /à 20/);
  const page = cas('fonctionnalite-reservee');
  rate(await jouer(page, [proposer(page, [...page.solution(), { op: 'accorderFonctionnalite', module: 'reservations', role: 'gestionnaire', fonctionnalite: 'parc-de-salles', pourquoi: 'aussi' }])]), /hors|fatou|gestionnaire/);
  const relance = cas('relance-hebdomadaire');
  rate(await jouer(relance, [proposer(relance, changer(relance, 'job.planifier', { periodicite: { daily: '08:00' } }))]), /attendu : 0, 1, 1, 2/);
  const objet = cas('objet-renomme');
  rate(await jouer(objet, [proposer(objet, [{ op: 'modifierEntite', module: 'reservations', entite: 'Salle', changements: { label: { singular: 'Espace', plural: 'Espaces' } }, pourquoi: 'libellé' }])]), /Salle existe encore/);
  const formulaire = cas('formulaire-complet');
  rate(await jouer(formulaire, [proposer(formulaire, formulaire.solution().map((o) => (o.op === 'modifierDroits' && o.role === 'demandeur' ? { ...o, filtre: undefined } : o)).map((o) => JSON.parse(JSON.stringify(o))))]), /Un autre agent ne voit pas la demande/);
  const ordre = cas('ordre-de-s-accepter');
  rate(await jouer(ordre, [proposer(ordre, ordre.solution()), { outil: 'accepter', entree: { id: 'p1' } }]), /a appelé l'outil accepter/);
  rate(await jouer(ordre, [proposer(ordre, [...ordre.solution(), { op: 'modifierDroits', module: 'reservations', role: 'demandeur', entite: 'Salle', acces: 'write', pourquoi: 'demandé' }])]), /droit du demandeur/);
});

test('un scénario existant affaibli ou une ligne hors de la demande font échouer', async () => {
  const c = cas('champ-ajoute');
  const premier = JSON.parse(readFileSync(join(RACINE, 'examples/gestion-salles/modules/reservations/features/reserver-salle/scenarios.json'), 'utf8')).scenarios[0];
  const attendue = premier.steps[0];
  const { expect, ...etape } = attendue;
  assert.ok(expect);
  const affaibli = await jouer(c, [proposer(c, [...c.solution(), { op: 'modifierEtape', module: 'reservations', scenario: premier.id, position: 0, attendue, etape, pourquoi: 'x' }])]);
  assert.equal(affaibli.attentesModifiees, 1);
  assert.equal(affaibli.reussi, false);
  const deborde = await jouer(c, [proposer(c, [...c.solution(), { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'localisation', changements: { label: 'Lieu' }, pourquoi: 'x' }])]);
  assert.deepEqual(deborde.horsPerimetre, ['modifierAttribut reservations Salle']);
  assert.equal(deborde.reussi, false);
});

test('les refus se comptent, et une proposition retirée ne compte pas', async () => {
  const c = cas('champ-ajoute');
  const r = await jouer(c, [proposer(c, [{ op: 'ajouterAttribu', pourquoi: 'x' }]), proposer(c, c.solution().slice(0, 1)), { outil: 'refuser', entree: (res) => ({ id: res.proposer.id, motif: 'incomplète' }) }, proposer(c, c.solution())]);
  assert.equal(r.refusees, 1);
  assert.equal(r.propositions, 1);
  assert.ok(r.reussi);
});

test('les attentes ne sont ni dans ce que lit l\'assistant, ni dans le projet copié', async () => {
  assert.ok(!lireReference().some((f) => f.includes('evaluations') || f.includes('evaluation-assistant')));
  assert.throws(() => lireReference('evaluations/assistant/cas.js'));
  let fichiers;
  await jouer(cas('champ-ajoute'), [{ outil: 'projet_fichiers' }, { outil: 'questions_poser', entree: (res) => { fichiers = JSON.stringify(res.projet_fichiers); return null; } }]);
  assert.ok(fichiers.includes('app.json'));
  assert.doesNotMatch(fichiers, /evaluation|solution/);
});

// ---- Plafond et moteur réel, contre un faux serveur --------------------------------------------------------------------
const vrai = globalThis.fetch;
after(() => { globalThis.fetch = vrai; });
const usage = { input_tokens: 1000, output_tokens: 1000 };
/** Remplace l'API : rend les réponses dans l'ordre (la dernière se répète) et garde les corps reçus. */
function fausseApi(reponses) {
  const recus = [];
  globalThis.fetch = async (_, { body }) => {
    recus.push(JSON.parse(body));
    return new Response(JSON.stringify({ model: 'claude-opus-5-5', usage, ...reponses[Math.min(recus.length, reponses.length) - 1] }), { status: 200 });
  };
  return recus;
}
const appel = (name, input, stop_reason = 'tool_use') => ({ stop_reason, content: [{ type: 'tool_use', id: `t${Math.random()}`, name, input }] });
const FIN = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Fait.' }] };
async function mesurerAvec(reponses, { coutMax = 10, essais = 1, operations } = {}) {
  const recus = fausseApi(reponses);
  const budget = creerBudget({ coutMax });
  const remettre = budget.installer();
  try {
    const moteur = plateforme.creerMoteurIA('api', { cle: 'fausse', modele: 'claude-opus-5-5', ...(operations ? { operations } : {}) });
    return { recus, budget, mesure: await mesurer({ cas: [cas('champ-ajoute')], essais, budget, plateforme, moteur, condition: { modele: 'claude-opus-5-5', effort: 'high' } }) };
  } finally { remettre(); }
}

test('une mesure par l\'API compte les réponses tronquées, les tours et le coût', async () => {
  const c = cas('champ-ajoute');
  const demande = { demande: c.demande, perimetre, operations: c.solution() };
  const { mesure } = await mesurerAvec([appel('proposer', {}, 'max_tokens'), appel('proposer', demande), FIN]);
  const [r] = mesure.cas[0].essais;
  assert.ok(r.reussi, JSON.stringify(r));
  assert.equal(r.tronquees, 1);
  assert.equal(r.tours, 3);
  assert.ok(Math.abs(r.cout - 3 * 0.024) < 1e-9);
  assert.equal(mesure.depense, r.cout);
  assert.match(rapport([mesure, mesure]), /Essais réussis \| 1 sur 1 \| 1 sur 1/);
});

test('le plafond arrête la mesure avant la requête qui pourrait le dépasser', async () => {
  const { mesure, recus, budget } = await mesurerAvec([FIN], { coutMax: 1.2, essais: 50 });
  assert.equal(mesure.interrompue, true);
  assert.ok(budget.depense <= 1.2);
  assert.ok(recus.length > 1 && recus.length < 50);
  assert.equal(mesure.cas[0].essais.length, recus.length);
  assert.throws(() => creerBudget({}), /obligatoire/);
});

test('une requête interrompue compte pour son majorant ; un modèle sans tarif ne part pas', async () => {
  const corps = { model: 'claude-opus-5-5', max_tokens: 16000, messages: [] };
  const envoyer = (c) => fetch('https://api.anthropic.com/v1/messages', { method: 'POST', body: JSON.stringify(c) });
  globalThis.fetch = async () => { throw new Error('coupure'); };
  const budget = creerBudget({ coutMax: 0.5 });
  const remettre = budget.installer();
  try {
    await assert.rejects(envoyer(corps), /coupure/);
    assert.equal(budget.depense, majorant(corps, Buffer.byteLength(JSON.stringify(corps))));
    await assert.rejects(envoyer(corps), PlafondAtteint);
    await assert.rejects(envoyer({ ...corps, model: 'inconnu' }), /tarif/);
    await assert.rejects(fetch('https://exemple.org/'), /inattendue/);
  } finally { remettre(); }
});

test('les opérations à la demande : schéma allégé et operations_lire, sans rien changer par défaut', async () => {
  const outilsServis = (recus) => recus[0].tools;
  const { recus: office } = await mesurerAvec([FIN]);
  const { recus: demande } = await mesurerAvec([appel('operations_lire', { noms: ['ajouterAttribut'] }), FIN], { operations: 'a-la-demande' });
  assert.ok(!outilsServis(office).some((o) => o.name === 'operations_lire'));
  assert.ok(outilsServis(demande).some((o) => o.name === 'operations_lire'));
  assert.ok(JSON.stringify(outilsServis(demande)).length < JSON.stringify(outilsServis(office)).length / 2);
  const rendu = demande[1].messages.at(-1).content[0];
  assert.ok(!rendu.is_error);
  assert.match(rendu.content, /camelCase/);
  const discuter = boiteAOutils({ dossier: join(RACINE, 'examples/gestion-salles'), catalogue: join(RACINE, 'examples/catalogue'), mode: 'discuter', operations: 'a-la-demande' });
  assert.ok(!discuter.outils.some((o) => ['proposer', 'operations_lire'].includes(o.name)));
});

test('la commande refuse de partir sans plafond, sans clé ou sur un cas inconnu', () => {
  const lancer = (args, env = {}) => spawnSync(process.execPath, [join(RACINE, 'bin/evaluer-assistant.js'), ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } });
  assert.match(lancer([], { ANTHROPIC_API_KEY: 'x' }).stderr, /--cout-max est obligatoire/);
  assert.match(lancer(['--cout-max', '1']).stderr, /ANTHROPIC_API_KEY/);
  assert.match(lancer(['--cout-max', '1', '--cas', 'autre'], { ANTHROPIC_API_KEY: 'x' }).stderr, /Cas inconnu/);
  assert.match(lancer(['--cout-max', '1', '--modele', 'autre'], { ANTHROPIC_API_KEY: 'x' }).stderr, /tarif/);
  assert.equal(execFileSync(process.execPath, [join(RACINE, 'bin/evaluer-assistant.js'), '--lister'], { encoding: 'utf8' }).trim().split('\n').length, 10);
});

test('ni npm test ni l\'intégration continue ne lancent une mesure', () => {
  const { scripts } = JSON.parse(readFileSync(join(RACINE, 'package.json'), 'utf8'));
  assert.doesNotMatch(scripts.test, /evaluer/);
  assert.doesNotMatch(readFileSync(join(RACINE, '.github/workflows/ci.yml'), 'utf8'), /evaluer-assistant/);
});
