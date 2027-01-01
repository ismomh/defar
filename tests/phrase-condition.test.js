// Une condition, une phrase (src/studio/phrase-condition.js, docs/conception-aider-l-analyste.md, section 1) : ce que la
// phrase écrit dans le modèle, ce qu'elle relit, et ce qu'elle laisse au composeur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluer, operateursNonTraduisibles } from '../src/evaluation.js';
import { complet } from '../src/studio/composeur-regle.js';
import { arbreDeLaPhrase, choixDe, direLaPhrase, expressionDeLaPhrase, ligneDuChamp, phraseDeLExpression, surChoix, valeursOffertes } from '../src/studio/phrase-condition.js';

const VOC = {
  objet: 'm:Mission', personnes: 'rh:Agent', regles: [], roles: [], reglages: [{ nom: 'seuil', label: 'Seuil de validation', type: 'integer' }],
  objets: {
    'm:Mission': { label: 'Mission', pluriel: 'Missions', champs: [
      { nom: 'objet', label: 'Objet', type: 'text' }, { nom: 'montant', label: 'Montant estimé', type: 'amount' }, { nom: 'depart', label: 'Date de départ', type: 'date' }, { nom: 'retour', label: 'Date de retour', type: 'date' },
      { nom: 'pays', label: 'Pays', type: 'enum', valeurs: [{ code: 'SN', label: 'Sénégal' }, { code: 'TG', label: 'Togo' }] }, { nom: 'urgent', label: 'Urgent', type: 'boolean' },
      { nom: 'demandeur', label: 'Demandeur', type: 'relation', cible: 'rh:Agent' }, { nom: 'salle', label: 'Salle', type: 'relation', cible: 'm:Salle' }] },
    'm:Salle': { label: 'Salle', pluriel: 'Salles', champs: [{ nom: 'capacite', label: 'Capacité', type: 'integer' }] },
    'rh:Agent': { label: 'Agent', pluriel: 'Agents', champs: [{ nom: 'nom', label: 'Nom', type: 'text' }] },
  },
};
const cst = (valeur) => ({ v: 'constante', valeur });
const champ = (chemin) => ({ v: 'champ', chemin });
const PHRASES = [
  ['Montant estimé dépasse 500 000', [{ champ: 'montant', choix: '>', b: cst(500000) }], { '>': [{ var: 'montant' }, 500000] }],
  ['Date de retour est plus de 3 jours après date de départ', [{ champ: 'retour', choix: 'apres>', b: champ('depart'), n: 3 }], { '>': [{ daysBetween: [{ var: 'depart' }, { var: 'retour' }] }, 3] }],
  ['Date de retour est exactement 15 jours avant aujourd\'hui', [{ champ: 'retour', choix: 'avant==', b: { v: 'today' }, n: 15 }], { '==': [{ daysBetween: [{ var: 'retour' }, { today: [] }] }, 15] }],
  ['Date de départ est dans les 7 jours qui viennent', [{ champ: 'depart', choix: 'prochains', n: 7 }], { '<=': [0, { daysBetween: [{ today: [] }, { var: 'depart' }] }, 7] }],
  ['Montant estimé dépasse seuil de validation et pays n\'est pas « Sénégal »', [{ champ: 'montant', choix: '>', b: { v: 'reglage', nom: 'seuil' } }, { champ: 'pays', choix: '!=', b: cst('SN') }], { and: [{ '>': [{ var: 'montant' }, { setting: 'seuil' }] }, { '!=': [{ var: 'pays' }, 'SN'] }] }],
  ['Demandeur est la personne connectée', [{ champ: 'demandeur', choix: '==', b: { v: 'currentUser' } }], null],
];

test('une phrase s\'écrit dans le modèle et se relit à l\'identique', () => {
  for (const [dite, lignes, attendue] of PHRASES) {
    const expr = expressionDeLaPhrase({ lignes });
    if (attendue) assert.deepEqual(expr, attendue, dite);
    assert.deepEqual(phraseDeLExpression(expr), { lignes, refuse: false }, dite);
    assert.equal(direLaPhrase({ lignes }, VOC).replace(/\s/g, ' '), dite);
  }
});

test('« refuser si » garde l\'inverse exact, et se relit', () => {
  for (const [, lignes] of PHRASES) {
    const expr = expressionDeLaPhrase({ lignes, refuse: true });
    assert.deepEqual(Object.keys(expr), ['!']);
    assert.deepEqual(phraseDeLExpression(expr), { lignes, refuse: true });
  }
  // Un montant absent ne dépasse rien : il n'est pas refusé.
  const expr = expressionDeLaPhrase({ lignes: PHRASES[0][1], refuse: true });
  assert.deepEqual([null, 10, 900000].map((montant) => evaluer(expr, { donnees: { montant } })), [true, true, false]);
});

test('ce que la phrase ne sait pas dire reste au composeur', () => {
  for (const e of [{ or: [{ '==': [{ var: 'pays' }, 'SN'] }, { '==': [{ var: 'pays' }, 'TG'] }] }, { '>': [{ '+': [{ var: 'montant' }, 1] }, 3] }, { rule: 'autre' }, { '>': [3, 2] }]) assert.equal(phraseDeLExpression(e), null, JSON.stringify(e));
  assert.deepEqual(phraseDeLExpression({ '==': [1, 1] }), { lignes: [], refuse: false }, 'une règle encore à écrire');
});

test('toute ligne de départ est complète ou dit ce qui manque, et toute comparaison d\'un filtre se joue en base', () => {
  for (const c of VOC.objets['m:Mission'].champs) {
    const l = ligneDuChamp(VOC, VOC.objet, c.nom);
    for (const { valeur } of choixDe(VOC, VOC.objet, c.nom)) {
      const suite = surChoix(VOC, VOC.objet, { ...l, choix: valeur });
      const arbre = arbreDeLaPhrase({ lignes: [suite] });
      const expr = expressionDeLaPhrase({ lignes: [suite] });
      if (!complet(arbre)) continue;
      // « A est 3 jours avant B » se relit « B est 3 jours après A » : la même chose, dite de l'autre côté.
      const relue = phraseDeLExpression(expr);
      assert.ok(relue, `${c.nom} ${valeur}`);
      assert.deepEqual(expressionDeLaPhrase(relue), expr);
      if (valeur !== 'contient') assert.deepEqual(operateursNonTraduisibles(expr), [], `${c.nom} ${valeur}`);
    }
  }
  assert.deepEqual(ligneDuChamp(VOC, VOC.objet, 'pays'), { champ: 'pays', choix: '==', b: cst('SN') });
  assert.deepEqual(valeursOffertes(VOC, VOC.objet, { champ: 'retour', choix: '<' }).map((x) => x.libelle), ['aujourd\'hui', 'Date de départ']);
  assert.ok(!choixDe(VOC, VOC.objet, 'salle').some((x) => x.valeur === '=='), 'un enregistrement ne se compare à rien de connu');
});
