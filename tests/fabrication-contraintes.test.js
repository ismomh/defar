// Famille « validation » : contraintes entre attributs, doublons, bornes de dates, formes de texte, règles exprimées et
// valeurs exigées par une transition. Chaque contrôle est vérifié par mutation : une application qui oublie la
// contrainte, qui l'applique trop fort ou qui ne la juge qu'à la création est prise en défaut.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, rapportControles } from '../src/fabrication/controles.js';
import { auDelaDe, casDesContraintes, texteHorsForme } from '../src/fabrication/controles/contraintes.js';

const racine = fileURLToPath(new URL('..', import.meta.url));

/**
 * Contrôles de la famille sur un exemple : attendre retouche le modèle que lisent les contrôles et l'application,
 * alterer celui que l'application seule exécute, transport ses réponses.
 */
async function controler(exemple, { attendre = null, alterer = null, transport = (t) => t } = {}) {
  const projet = await chargerProjet(join(racine, 'examples', exemple), { catalogue: join(racine, 'examples/catalogue') });
  const { modele: resolu, essai, ressources } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, resolu);
  const modele = structuredClone(resolu);
  attendre?.(modele);
  const execute = structuredClone(modele);
  alterer?.(execute);
  const moteur = creerMoteur(execute, { implementations, essai, ressources });
  moteur.reinitialiser();
  return jouerControles({ modele, essai, ressources, transport: transport(transportLocal(creerApi(moteur))), familles: ['validation'] });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);
const pris = (bilan, motif) => assert.ok(echecs(bilan).some((d) => motif.test(d)), `${motif}\n${rapportControles(bilan)}`);
const contraintes = (m, ref, garder) => { m.entities[ref].constraints = m.entities[ref].constraints.filter(garder); };

describe('famille « validation » : contraintes entre attributs', () => {
  test('les exemples passent, et chaque sorte de contrainte y est exercée', async () => {
    const descriptions = [];
    for (const exemple of ['gestion-salles', 'suivi-achats', 'conges', 'epreuve-reprise']) {
      const bilan = await controler(exemple);
      assert.ok(bilan.ok, rapportControles(bilan));
      descriptions.push(...bilan.controles.map((c) => c.description));
    }
    for (const motif of [/422, after/, /422, requiredIf/, /422, expr/, /combinaison déjà prise/, /valeur de code déjà prise/, /422, pattern/, /422, notInPast/, /modification : .*422, after/, /se refuse sans .*422, required/, /n'est pas refusé pour ce motif/]) {
      assert.ok(descriptions.some((d) => motif.test(d)), `aucun contrôle : ${motif}`);
    }
  });

  test('une contrainte oubliée est détectée : after, unique combiné, requiredIf, expr', async () => {
    pris(await controler('gestion-salles', { alterer: (m) => contraintes(m, 'reservations:Reservation', (c) => c.rule !== 'after') }), /fin doit être postérieur à debut .* est refusé/);
    pris(await controler('suivi-achats', { alterer: (m) => contraintes(m, 'budget:LigneBudgetaire', (c) => c.rule !== 'unique') }), /combinaison déjà prise/);
    pris(await controler('suivi-achats', { alterer: (m) => contraintes(m, 'achats:DemandeAchat', (c) => c.field !== 'justification') }), /justification est obligatoire/);
    pris(await controler('conges', { alterer: (m) => contraintes(m, 'conges:DemandeConge', (c) => c.rule !== 'expr') }), /La date de fin ne peut pas précéder/);
  });

  test('une borne stricte rendue large, ou large rendue stricte, est détectée', async () => {
    // « après » qui admet l'égalité : la faute choisie est deux dates égales.
    const large = await controler('suivi-achats', { alterer: (m) => {
      const c = m.entities['budget:Exercice'].constraints[0];
      m.entities['budget:Exercice'].constraints = [{ rule: 'expr', message: c.message, expr: { '>=': [{ var: 'fin' }, { var: 'debut' }] } }];
    } });
    pris(large, /fin doit être postérieur à debut/);
    const stricte = await controler('conges', { alterer: (m) => {
      const c = m.entities['conges:DemandeConge'].constraints.find((x) => x.rule === 'expr');
      c.expr = { '>': [{ var: 'dateFin' }, { var: 'dateDebut' }] };
    } });
    pris(stricte, /n'est pas refusé pour ce motif/);
  });

  test('une règle de validation exprimée oubliée est détectée', async () => {
    pris(await controler('epreuve-cloisonnement', { alterer: (m) => { m.entities['acces:DemandeAcces'].validations = []; } }), /règle « Délai de prévenance respecté »/);
  });

  test('une contrainte jugée à la création seule est détectée à la modification', async () => {
    const bilan = await controler('suivi-achats', { transport: (t) => async (methode, chemin, o) => {
      const r = await t(methode, chemin, o);
      return methode === 'PATCH' && r.status === 422 ? { status: 200, corps: {} } : r;
    } });
    pris(bilan, /budget:Exercice, modification : fin doit être postérieur à debut/);
    assert.ok(echecs(bilan).every((d) => d.includes('modification')));
  });

  test('une valeur exigée par une transition et non réclamée est détectée', async () => {
    const bilan = await controler('suivi-achats', { alterer: (m) => {
      for (const w of m.workflows) for (const t of w.transitions) t.requires = [];
      for (const e of Object.values(m.entities)) e.constraints = e.constraints.filter((c) => c.rule !== 'requiredIf');
    } });
    pris(bilan, /se refuse sans /);
  });
});

describe('famille « validation » : contraintes d\'un attribut', () => {
  const EXERCICE = 'budget:Exercice';

  test('unique, forme, décimales, chiffres et passé oubliés sont détectés', async () => {
    const attendre = (m) => { Object.assign(m.entities['budget:LigneBudgetaire'].members.dotation, { scale: 2, precision: 8 }); };
    const juste = await controler('suivi-achats', { attendre });
    assert.ok(juste.ok, rapportControles(juste));
    const oublie = await controler('suivi-achats', { attendre, alterer: (m) => {
      for (const e of Object.values(m.entities)) for (const x of Object.values(e.members)) for (const option of ['unique', 'pattern', 'scale', 'precision', 'notInPast']) delete x[option];
    } });
    for (const motif of [/valeur de code déjà prise/, /n'a pas la forme attendue/, /dotation : plus de 2 décimale/, /dotation : plus de 8 chiffres/, /dateBesoin : une valeur dans le passé/]) pris(oublie, motif);
  });

  test('les bornes d\'une date sont exercées au jour près', async () => {
    const attendre = (m) => { Object.assign(m.entities[EXERCICE].members.debut, { min: '2020-01-01', max: '2040-12-31' }); };
    const juste = await controler('suivi-achats', { attendre });
    assert.ok(juste.ok, rapportControles(juste));
    const decale = await controler('suivi-achats', { attendre, alterer: (m) => { Object.assign(m.entities[EXERCICE].members.debut, { min: '2019-12-31', max: '2041-01-01' }); } });
    pris(decale, /debut : avant 2020-01-01 est refusé/);
    pris(decale, /debut : après 2040-12-31 est refusé/);
  });

  test('aides : valeur au-delà d\'une borne, texte hors forme', () => {
    assert.equal(auDelaDe('date', '2028-03-01', -1, 'UTC'), '2028-02-29');
    assert.equal(auDelaDe('time', '08:00', -1, 'UTC'), '07:59');
    assert.equal(auDelaDe('time', '00:00', -1, 'UTC'), null, 'rien n\'est avant minuit');
    assert.equal(auDelaDe('datetime', '2027-01-11T09:00', 1, 'Africa/Dakar'), '2027-01-11T09:01:00.000Z');
    assert.equal(texteHorsForme({ pattern: '[A-Z]{3}' }), '§');
    assert.equal(texteHorsForme({ pattern: '.*' }), null, 'une forme qui admet tout ne s\'exerce pas');
  });

  test('une contrainte hors de portée ne donne aucun cas, plutôt qu\'un faux', () => {
    const modele = { enums: {}, rules: {}, entities: { 'm:E': {
      members: { a: { kind: 'attribute', type: 'integer' }, c: { kind: 'attribute', type: 'integer', computed: {} }, r: { kind: 'relation', relation: 'manyToOne' } },
      constraints: [
        { rule: 'expr', message: 'calculé', expr: { '>': [{ var: 'c' }, 0] } },
        { rule: 'expr', message: 'lié', expr: { '==': [{ var: 'r.code' }, 'X'] } },
        { rule: 'expr', message: 'toujours vrai', expr: { '==': [1, 1] } },
        { rule: 'expr', message: 'simple', expr: { '<': [{ var: 'a' }, 7] } },
      ],
    } } };
    const cas = casDesContraintes(modele, 'm:E', { saisissable: (n) => n === 'a', etats: {}, maintenant: 0 });
    assert.deepEqual(cas.map((c) => [c.erreur.message, c.faute, c.juste]), [['simple', { a: 10 }, { a: 0 }]]);
  });
});
