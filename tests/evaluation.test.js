import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluer, estVrai, operateursNonTraduisibles, ErreurEvaluation } from '../src/evaluation.js';
import {
  OPERATEURS_STANDARD, OPERATEURS_PLATEFORME as op, OPERATEUR_REGLE, OPERATEUR_PARAMETRE, OPERATEUR_MESURE, OPERATEUR_SOI, parcourirExpression,
  lireDate, lireInstant, lireHeure, dateDansFuseau, verifierFuseau, fuseauDuServeur,
} from '../src/operateurs.js';
import { pointeur } from '../src/anomalies.js';

const lireVecteurs = (nom) => JSON.parse(readFileSync(new URL(`./vecteurs/${nom}`, import.meta.url), 'utf8'));
const EXPRESSIONS = lireVecteurs('expressions.json');
const FILTRES = lireVecteurs('filtres.json');
const PARAMETRES = lireVecteurs('parametres.json');
const MESURES = lireVecteurs('mesures.json');
const ACTIONS = lireVecteurs('actions.json');

/** Registre de règles d'un vecteur (regles : nom → expression, évaluée avec les paramètres de l'appel). */
const registreDe = (regles) => (regles ? (ref, params, ctx) => {
  if (!Object.hasOwn(regles, ref)) throw new ErreurEvaluation(`règle inconnue : ${ref}`, { code: 'regle-inconnue' });
  return evaluer(regles[ref], { ...ctx, params });
} : undefined);

/** Erreur levée par une évaluation qui doit échouer (le test échoue si elle réussit). */
function erreurDe(expr, contexte) {
  try {
    evaluer(expr, contexte);
  } catch (e) {
    assert.ok(e instanceof ErreurEvaluation, `ErreurEvaluation attendue, pas ${e?.name} : ${e?.message}`);
    return e;
  }
  return assert.fail(`l'évaluation de ${JSON.stringify(expr)} aurait dû échouer`);
}

/** Opérateurs employés dans une expression (clé de tout objet à une clé). */
function operateursDe(expr, trouves = new Set()) {
  if (Array.isArray(expr)) expr.forEach((e) => operateursDe(e, trouves));
  else if (expr !== null && typeof expr === 'object') {
    const cles = Object.keys(expr);
    if (cles.length === 1) trouves.add(cles[0]);
    cles.forEach((cle) => operateursDe(expr[cle], trouves));
  }
  return trouves;
}

/** Gèle une valeur en profondeur : toute modification lèverait une erreur. */
function geler(v) {
  if (v !== null && typeof v === 'object') {
    Object.values(v).forEach(geler);
    Object.freeze(v);
  }
  return v;
}

// ---------------------------------------------------------------- vecteurs de conformité

describe('vecteurs de conformité : expressions (tests/vecteurs/expressions.json)', () => {
  for (const v of EXPRESSIONS) {
    test(v.nom, () => {
      const contexte = { ...v.contexte, donnees: v.donnees, params: v.params };
      if (v.erreur) erreurDe(v.expr, contexte);
      else assert.deepStrictEqual(evaluer(v.expr, contexte), v.attendu);
    });
  }
});

describe('vecteurs de conformité : filtres (tests/vecteurs/filtres.json)', () => {
  for (const f of FILTRES) {
    test(f.nom, () => {
      const retenus = f.enregistrements
        .filter((enregistrement) => estVrai(evaluer(f.filtre, { ...f.contexte, donnees: enregistrement })))
        .map((enregistrement) => enregistrement.id);
      assert.deepStrictEqual(retenus, f.attendus);
    });
  }
});

describe('vecteurs de conformité : dans une action (tests/vecteurs/actions.json)', () => {
  for (const v of ACTIONS.expressions) {
    test(v.nom, () => {
      const { enregistrements, ...contexte } = { ...v.contexte, donnees: v.donnees, params: v.params };
      if (enregistrements) contexte.enregistrements = (ref) => enregistrements[ref];
      if (v.erreur) erreurDe(v.expr, contexte);
      else assert.deepStrictEqual(evaluer(v.expr, contexte), v.attendu);
    });
  }

  test('tenue : noms uniques, valeur ou erreur, chaque vecteur lit « self » ou « found »', () => {
    const noms = ACTIONS.expressions.map((v) => v.nom);
    assert.deepEqual(noms.filter((nom, i) => noms.indexOf(nom) !== i), []);
    for (const v of ACTIONS.expressions) {
      assert.notEqual('attendu' in v, 'erreur' in v, v.nom);
      assert.ok(['self', 'found'].some((op) => operateursDe(v.expr).has(op)), v.nom);
    }
  });
});

describe('vecteurs de conformité : paramètres applicatifs (tests/vecteurs/parametres.json)', () => {
  for (const v of PARAMETRES.expressions) {
    test(v.nom, () => {
      const contexte = { ...v.contexte, donnees: v.donnees, params: v.params, regles: registreDe(v.regles) };
      if (v.erreur) erreurDe(v.expr, contexte);
      else assert.deepStrictEqual(evaluer(v.expr, contexte), v.attendu);
    });
  }
  for (const f of PARAMETRES.filtres) {
    test(`filtre — ${f.nom}`, () => {
      const retenus = f.enregistrements
        .filter((enregistrement) => estVrai(evaluer(f.filtre, { ...f.contexte, donnees: enregistrement })))
        .map((enregistrement) => enregistrement.id);
      assert.deepStrictEqual(retenus, f.attendus);
    });
  }

  test('tenue : forme documentée, noms uniques, filtres traduisibles, nom absent et argument non littéral couverts', () => {
    const champs = new Set(['nom', 'expr', 'donnees', 'params', 'contexte', 'regles', 'attendu', 'erreur']);
    const champsFiltre = new Set(['nom', 'filtre', 'enregistrements', 'contexte', 'attendus']);
    const champsContexte = new Set(['horloge', 'fuseau', 'utilisateur', 'parametresApplicatifs']);
    const noms = [...PARAMETRES.expressions, ...PARAMETRES.filtres].map((v) => v.nom);
    assert.deepEqual(noms.filter((nom, i) => noms.indexOf(nom) !== i), []);
    for (const v of PARAMETRES.expressions) {
      assert.deepEqual(Object.keys(v).filter((c) => !champs.has(c)), [], v.nom);
      assert.notEqual('attendu' in v, 'erreur' in v, v.nom);
      assert.deepEqual(Object.keys(v.contexte ?? {}).filter((c) => !champsContexte.has(c)), [], v.nom);
      assert.ok(operateursDe(v.expr).has(OPERATEUR_PARAMETRE) || Object.values(v.regles ?? {}).some((e) => operateursDe(e).has(OPERATEUR_PARAMETRE)), v.nom);
    }
    for (const f of PARAMETRES.filtres) {
      assert.deepEqual(Object.keys(f).filter((c) => !champsFiltre.has(c)), [], f.nom);
      assert.deepEqual(Object.keys(f.contexte ?? {}).filter((c) => !champsContexte.has(c)), [], f.nom);
      assert.deepEqual(operateursNonTraduisibles(f.filtre), [], f.nom);
      assert.ok(operateursDe(f.filtre).has(OPERATEUR_PARAMETRE), f.nom);
    }
    const erreurs = PARAMETRES.expressions.filter((v) => v.erreur);
    assert.ok(erreurs.some((v) => typeof v.expr.setting === 'string'), 'nom absent');
    assert.ok(erreurs.some((v) => typeof v.expr.setting === 'object'), 'argument non littéral');
  });

  test('un nom absent lève parametre-applicatif-inconnu ; un argument non littéral, arite-operateur', () => {
    assert.equal(erreurDe({ setting: 'conges:inconnu' }, { parametresApplicatifs: { 'conges:seuil': 1 } }).code, 'parametre-applicatif-inconnu');
    assert.equal(erreurDe({ setting: 'conges:seuil' }, {}).code, 'parametre-applicatif-inconnu');
    assert.equal(erreurDe({ setting: { var: 'nom' } }, { donnees: { nom: 'conges:seuil' }, parametresApplicatifs: { 'conges:seuil': 1 } }).code, 'arite-operateur');
    assert.throws(() => evaluer(1, { parametresApplicatifs: [] }), (e) => e.code === 'contexte-invalide');
  });
});

describe('vecteurs de conformité : mesures, dates et textes (tests/vecteurs/mesures.json)', () => {
  /** Contexte d'un vecteur : ses enregistrements (objet → liste) deviennent la fonction que demande « measure ». */
  const contexteDe = ({ enregistrements, ...contexte } = {}) => ({ ...contexte, ...(enregistrements ? { enregistrements: (objet) => enregistrements[objet] } : {}) });
  for (const v of MESURES.expressions) {
    test(v.nom, () => {
      const contexte = { ...contexteDe(v.contexte), donnees: geler(v.donnees), params: v.params };
      if (v.erreur) erreurDe(v.expr, contexte);
      else assert.deepStrictEqual(evaluer(geler(v.expr), contexte), v.attendu);
    });
  }
  for (const f of MESURES.filtres) {
    test(`filtre — ${f.nom}`, () => {
      assert.deepEqual(operateursNonTraduisibles(f.filtre), []);
      const retenus = f.enregistrements.filter((e) => estVrai(evaluer(f.filtre, { ...f.contexte, donnees: e }))).map((e) => e.id);
      assert.deepStrictEqual(retenus, f.attendus);
    });
  }
  test('tenue : noms uniques, un attendu ou une erreur, les huit mots couverts', () => {
    const noms = [...MESURES.expressions, ...MESURES.filtres].map((v) => v.nom);
    assert.deepEqual(noms.filter((nom, i) => noms.indexOf(nom) !== i), []);
    for (const v of MESURES.expressions) assert.notEqual('attendu' in v, 'erreur' in v, v.nom);
    for (const mot of [OPERATEUR_MESURE, OPERATEUR_SOI, 'workingDays', 'startOf', 'endOf', 'datePart', 'unique', 'normalize']) {
      assert.ok(MESURES.expressions.some((v) => operateursDe(v.expr).has(mot)), mot);
    }
  });
  test('sans accès aux enregistrements, une mesure échoue (mesure-sans-donnees)', () => {
    assert.equal(erreurDe({ measure: ['count', 'budget:Engagement'] }, {}).code, 'mesure-sans-donnees');
    assert.throws(() => evaluer(1, { enregistrements: [] }), (e) => e.code === 'contexte-invalide');
  });
});

describe('tenue des fichiers de vecteurs', () => {
  const CHAMPS_EXPRESSION = new Set(['nom', 'expr', 'donnees', 'params', 'contexte', 'attendu', 'erreur']);
  const CHAMPS_FILTRE = new Set(['nom', 'filtre', 'enregistrements', 'contexte', 'attendus']);
  const CHAMPS_CONTEXTE = new Set(['horloge', 'fuseau', 'utilisateur']);
  const horsDe = (objet, champs) => Object.keys(objet).filter((cle) => !champs.has(cle));
  const emploie = (expr, ...operateurs) => operateurs.some((o) => operateursDe(expr).has(o));

  test('au moins 150 vecteurs d\'expressions et 40 cas de filtres', () => {
    assert.ok(EXPRESSIONS.length >= 150, `${EXPRESSIONS.length} vecteurs d'expressions`);
    assert.ok(FILTRES.length >= 40, `${FILTRES.length} cas de filtres`);
  });

  test('les noms sont uniques', () => {
    for (const liste of [EXPRESSIONS, FILTRES]) {
      const noms = liste.map((v) => v.nom);
      assert.deepEqual(noms.filter((nom, i) => noms.indexOf(nom) !== i), []);
    }
  });

  test('chaque vecteur d\'expression a la forme documentée', () => {
    for (const v of EXPRESSIONS) {
      assert.ok(typeof v.nom === 'string' && v.nom !== '', JSON.stringify(v));
      assert.deepEqual(horsDe(v, CHAMPS_EXPRESSION), [], v.nom);
      assert.ok('expr' in v && 'donnees' in v, v.nom);
      assert.notEqual('attendu' in v, 'erreur' in v, `${v.nom} : « attendu » ou « erreur », pas les deux`);
      if ('erreur' in v) assert.equal(v.erreur, true, v.nom);
      assert.deepEqual(horsDe(v.contexte ?? {}, CHAMPS_CONTEXTE), [], v.nom);
    }
  });

  test('chaque cas de filtre a la forme documentée', () => {
    for (const f of FILTRES) {
      assert.ok(typeof f.nom === 'string' && f.nom !== '', JSON.stringify(f));
      assert.deepEqual(horsDe(f, CHAMPS_FILTRE), [], f.nom);
      assert.ok('filtre' in f && Array.isArray(f.enregistrements) && Array.isArray(f.attendus), f.nom);
      assert.deepEqual(horsDe(f.contexte ?? {}, CHAMPS_CONTEXTE), [], f.nom);
      const identifiants = f.enregistrements.map((e) => e.id);
      assert.ok(identifiants.every((id) => typeof id === 'string'), `${f.nom} : chaque enregistrement a un identifiant`);
      assert.equal(new Set(identifiants).size, identifiants.length, `${f.nom} : identifiants en double`);
      // Les attendus sont des identifiants du cas, dans l'ordre des enregistrements.
      assert.deepEqual(identifiants.filter((id) => f.attendus.includes(id)), f.attendus, f.nom);
    }
  });

  test('un vecteur qui lit l\'horloge la fixe', () => {
    for (const v of [...EXPRESSIONS.map((e) => ({ ...e, expression: e.expr })), ...FILTRES.map((f) => ({ ...f, expression: f.filtre }))]) {
      if (emploie(v.expression, 'today', 'now')) assert.ok(v.contexte?.horloge, `${v.nom} : horloge absente`);
    }
  });

  test('chaque opérateur apparaît dans au moins un vecteur', () => {
    const employes = new Set();
    for (const v of EXPRESSIONS) operateursDe(v.expr, employes);
    for (const f of FILTRES) operateursDe(f.filtre, employes);
    // setting a son propre fichier (parametres.json), que les cibles rejouent avec la capacité settings/1.
    for (const v of PARAMETRES.expressions) operateursDe(v.expr, employes);
    // De même les mots de la capacité expressions/2 (mesures.json).
    for (const v of MESURES.expressions) operateursDe(v.expr, employes);
    const attendus = [...OPERATEURS_STANDARD, ...Object.keys(op), OPERATEUR_REGLE, OPERATEUR_PARAMETRE];
    assert.deepEqual(attendus.filter((o) => !employes.has(o)), []);
  });

  test('chaque filtre reste dans le sous-ensemble traduisible en requête', () => {
    for (const f of FILTRES) assert.deepEqual(operateursNonTraduisibles(f.filtre), [], f.nom);
  });

  test('les filtres couvrent chaque opérateur du sous-ensemble (sauf rule, qui demande un registre)', () => {
    const employes = new Set();
    for (const f of FILTRES) operateursDe(f.filtre, employes);
    const sousEnsemble = ['var', '==', '===', '!=', '!==', '<', '<=', '>', '>=', 'in', 'and', 'or', '!', '!!', 'today', 'now', 'currentUser', 'hasRole'];
    assert.deepEqual(sousEnsemble.filter((o) => !employes.has(o)), []);
  });
});

// ---------------------------------------------------------------- interface de evaluer

describe('evaluer : contexte', () => {
  test('sans contexte : pas de données, pas d\'utilisateur, fuseau UTC', () => {
    assert.equal(evaluer(42), 42);
    assert.equal(evaluer({ var: 'participants' }), null);
    assert.equal(evaluer({ currentUser: [] }), null);
    assert.equal(evaluer({ hasRole: ['gestionnaire'] }), false);
    assert.equal(evaluer({ '+': [1, 2] }, null), 3);
    assert.equal(evaluer({ today: [] }, { horloge: '2027-01-10T23:30:00Z' }), '2027-01-10');
  });

  test('l\'horloge est une chaîne ISO 8601 ou une Date', () => {
    const instant = new Date(Date.UTC(2027, 0, 10, 23, 30));
    for (const horloge of [instant, '2027-01-10T23:30:00Z', '2027-01-11T00:30:00+01:00', '2027-01-10T23:30']) {
      assert.equal(evaluer({ now: [] }, { horloge }), '2027-01-10T23:30:00.000Z');
    }
    // Sans décalage, l'horloge est lue dans le fuseau de l'application.
    assert.equal(evaluer({ now: [] }, { horloge: '2027-01-11T00:30', fuseau: 'Africa/Porto-Novo' }), '2027-01-10T23:30:00.000Z');
  });

  test('sans horloge : l\'instant présent, le même pendant toute l\'évaluation', () => {
    const avant = Date.now();
    const maintenant = Date.parse(evaluer({ now: [] }));
    assert.ok(avant <= maintenant && maintenant <= Date.now());
    assert.match(evaluer({ today: [] }), /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(evaluer({ '==': [{ now: [] }, { now: [] }] }), true);
    assert.equal(evaluer({ hoursBetween: [{ now: [] }, { now: [] }] }), 0);
  });

  test('un contexte invalide est refusé', () => {
    const cas = [
      42,
      { fuseau: 'Mars/Olympus' },
      { fuseau: 12 },
      { horloge: 'demain' },
      { horloge: '2027-01-10' },
      { horloge: new Date(NaN) },
      { params: [1] },
      { regles: {} },
      { utilisateur: 'awa' },
      { utilisateur: { enregistrement: { id: 'a1' }, roles: 'gestionnaire' } },
    ];
    for (const contexte of cas) {
      assert.throws(() => evaluer(1, contexte), (e) => e instanceof ErreurEvaluation && e.code === 'contexte-invalide', JSON.stringify(contexte));
    }
    assert.match(erreurDe(1, { fuseau: 'Mars/Olympus' }).message, /fuseau horaire inconnu/);
  });

  test('ni l\'expression ni les données ne sont modifiées', () => {
    const donnees = geler({
      objet: 'Comité', participants: 8, salle: { id: 's1', capacite: 12 },
      lignes: [{ id: 'l1', quantite: 2, prixUnitaire: 1500 }, { id: 'l2', quantite: 1, prixUnitaire: 250.5 }],
    });
    const expressions = geler([
      { map: [{ var: 'lignes' }, { '*': [{ var: 'quantite' }, { var: 'prixUnitaire' }] }] },
      { filter: [{ var: 'lignes' }, { '>': [{ var: 'quantite' }, 1] }] },
      { reduce: [{ var: 'lignes' }, { '+': [{ var: 'accumulator' }, { var: 'current.quantite' }] }, 0] },
      { merge: [{ var: 'lignes' }, [{ var: 'salle' }]] },
      { missing: ['objet', 'debut'] },
      { var: ['commentaire', 'aucun'] },
      { if: [{ some: [{ var: 'lignes' }, { '==': [{ var: 'id' }, 'l2'] }] }, { cat: [{ var: 'objet' }, ' : ', { var: 'salle.capacite' }] }, null] },
    ]);
    const params = geler({ seuil: 5 });
    assert.deepEqual(expressions.map((expr) => evaluer(expr, { donnees, params })), [
      [3000, 250.5],
      [{ id: 'l1', quantite: 2, prixUnitaire: 1500 }],
      3,
      [...donnees.lignes, donnees.salle],
      ['debut'],
      'aucun',
      'Comité : 12',
    ]);
  });

  test('une même expression s\'évalue sur de nombreux enregistrements', () => {
    const expr = { '<=': [{ var: 'participants' }, { var: 'salle.capacite' }] };
    const resultats = [8, 12, 15, null].map((participants) => evaluer(expr, { donnees: { participants, salle: { id: 's1', capacite: 12 } } }));
    assert.deepEqual(resultats, [true, true, false, false]);
    // Une expression refusée l'est à chaque évaluation.
    const fautive = { or: [true, { inconnu: [] }] };
    assert.equal(erreurDe(fautive).code, 'operateur-inconnu');
    assert.equal(erreurDe(fautive).code, 'operateur-inconnu');
  });

  test('log rend son argument et le remet au journal du contexte, sans rien écrire', () => {
    const vus = [];
    assert.equal(evaluer({ log: [{ var: 'participants' }] }, { donnees: { participants: 8 }, journal: (v) => vus.push(v) }), 8);
    assert.deepEqual(vus, [8]);
    assert.equal(evaluer({ log: 'sans journal' }), 'sans journal');
  });

  test('vérité des valeurs (estVrai)', () => {
    for (const faux of [null, undefined, false, 0, '', []]) assert.equal(estVrai(faux), false, JSON.stringify(faux));
    for (const vrai of [true, 1, -1, 0.5, '0', 'false', ' ', [0], [[]], {}, { id: 's1' }]) assert.equal(estVrai(vrai), true, JSON.stringify(vrai));
  });
});

describe('evaluer : erreurs', () => {
  test('ErreurEvaluation : message en français, code stable, chemin de l\'opérateur fautif', () => {
    const e = erreurDe({ and: [true, { heuresEntre: [1, 2] }] });
    assert.ok(e instanceof Error);
    assert.equal(e.name, 'ErreurEvaluation');
    assert.equal(e.code, 'operateur-inconnu');
    assert.deepEqual(e.chemin, ['and', 1]);
    assert.match(e.message, /l'opérateur « heuresEntre » n'existe ni dans JSON Logic ni dans la bibliothèque de la plateforme/);
    for (const nom of Object.keys(op)) assert.ok(e.message.includes(nom), `le message cite ${nom}`);
  });

  test('le chemin suit les arguments jusqu\'à l\'opérateur fautif', () => {
    const expr = { if: [{ var: 'ok' }, { '*': [2, { cat: ['a', { var: 'salle' }] }] }, 0] };
    const e = erreurDe(expr, { donnees: { ok: true, salle: { id: 's1' } } });
    assert.equal(e.code, 'type-operande');
    assert.deepEqual(e.chemin, ['if', 1, '*', 1]);
    assert.equal(pointeur(...e.chemin), '/if/1/*/1');
    assert.match(e.message, /« cat » assemble des textes, des nombres et des booléens, pas un enregistrement/);
    // Sans crochets autour de l'argument, le chemin n'a pas d'indice.
    assert.deepEqual(erreurDe({ '!': { '+': ['a', 1] } }).chemin, ['!']);
    // Dans une liste littérale et dans un opérateur de liste.
    assert.deepEqual(erreurDe([1, { '+': ['a', 1] }]).chemin, [1]);
    assert.deepEqual(erreurDe({ map: [[1], { max: ['a'] }] }).chemin, ['map', 1]);
  });

  test('opérateur inconnu : refusé avant toute évaluation, même dans une branche morte', () => {
    const e = erreurDe({ if: [true, 1, { inconnu: [] }] });
    assert.equal(e.code, 'operateur-inconnu');
    assert.deepEqual(e.chemin, ['if', 2]);
    assert.equal(erreurDe({ rule: ['r', { p: { inconnu: [] } }] }, { regles: () => true }).code, 'operateur-inconnu');
  });

  test('les noms hérités de Object ne sont pas des opérateurs', () => {
    for (const nom of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf']) {
      const expr = JSON.parse(`{"${nom}":[1]}`);
      assert.equal(erreurDe(expr).code, 'operateur-inconnu', nom);
      const signalements = [];
      parcourirExpression(expr, (type, chemin, details) => signalements.push({ type, ...details }));
      assert.deepEqual(signalements, [{ type: 'operateur-inconnu', op: nom }]);
      assert.deepEqual(operateursNonTraduisibles(expr), [{ op: nom, chemin: [] }]);
    }
  });

  test('var ne lit que les données : ni propriété ni prototype de JavaScript', () => {
    const donnees = { objet: 'Comité', lignes: [{ id: 'l1' }], salle: { id: 's1' } };
    for (const nom of ['__proto__', 'constructor', 'toString', 'objet.length', 'lignes.length', 'salle.constructor.name', 'lignes.-1', 'lignes.01x']) {
      assert.equal(evaluer(JSON.parse(`{"var":"${nom}"}`), { donnees }), null, nom);
    }
    assert.equal(evaluer({ var: 'toString' }, { donnees, params: {} }), null);
    assert.equal(evaluer({ missing: ['constructor'] }, { donnees }).length, 1);
  });

  test('arité', () => {
    const cas = [
      [{ today: [1] }, '« today » attend 0 argument(s), 1 fourni(s)'],
      [{ hoursBetween: ['2027-01-11T09:00:00Z'] }, '« hoursBetween » attend 2 argument(s), 1 fourni(s)'],
      [{ hasRole: [] }, '« hasRole » attend 1 argument(s), 0 fourni(s)'],
      [{ '==': [1] }, '« == » attend 2 argument(s), 1 fourni(s)'],
      [{ '<': [1, 2, 3, 4] }, '« < » attend 2 ou 3 argument(s), 4 fourni(s)'],
      [{ '-': [] }, '« - » attend 1 ou 2 argument(s), 0 fourni(s)'],
      [{ max: [] }, '« max » attend au moins 1 argument(s), 0 fourni(s)'],
      [{ var: ['a', 1, 2] }, '« var » attend 0 à 2 argument(s), 3 fourni(s)'],
    ];
    for (const [expr, message] of cas) {
      const e = erreurDe(expr);
      assert.equal(e.code, 'arite-operateur', JSON.stringify(expr));
      assert.equal(e.message, message);
      assert.deepEqual(e.chemin, []);
    }
  });

  test('opérandes du mauvais type', () => {
    const cas = [
      [{ '+': ['1', 2] }, /« \+ » attend des nombres, pas le texte "1"/],
      [{ '*': [true, 2] }, /« \* » attend des nombres, pas le booléen true/],
      [{ '-': ['2027-01-11', '2027-01-10'] }, /« - » attend des nombres/],
      [{ min: [1, [2]] }, /« min » attend des nombres, pas une liste/],
      [{ map: ['abc', { var: '' }] }, /« map » attend une liste, pas le texte "abc"/],
      [{ all: [{ var: '' }, true] }, /« all » attend une liste, pas un enregistrement/],
      [{ cat: ['a', [1]] }, /« cat » assemble des textes, des nombres et des booléens, pas une liste/],
      [{ substr: [12, 0] }, /« substr » attend un texte, pas le nombre 12/],
      [{ substr: ['abc', 0.5] }, /« substr » attend un début et une longueur entiers/],
      [{ missing_some: ['1', ['a']] }, /« missing_some » attend un nombre minimal/],
      [{ hasRole: [5] }, /« hasRole » attend le nom d'un rôle du module, pas 5/],
      [{ hoursBetween: ['2027-01-10', '2027-01-11'] }, /« hoursBetween » attend un instant ISO 8601/],
      [{ daysBetween: ['2027-02-30', '2027-03-01'] }, /« daysBetween » attend une date AAAA-MM-JJ ou un instant ISO 8601, pas "2027-02-30"/],
    ];
    for (const [expr, message] of cas) {
      const e = erreurDe(expr, { donnees: { id: 'r1' } });
      assert.equal(e.code, 'type-operande', JSON.stringify(expr));
      assert.match(e.message, message);
    }
    // L'erreur d'une implémentation de référence est gardée comme cause.
    assert.ok(erreurDe({ hoursBetween: ['x', 'y'] }).cause instanceof TypeError);
  });

  test('nom de variable invalide', () => {
    assert.equal(erreurDe({ var: { var: 'champ' } }, { donnees: { champ: 'participants' } }).code, 'variable-invalide');
    assert.equal(erreurDe({ var: [true] }).code, 'variable-invalide');
    assert.equal(erreurDe({ missing: [1.5] }).code, 'variable-invalide');
    // Un objet à une clé est une opération, même là où l'on attendrait une donnée.
    assert.equal(erreurDe({ missing: [{ id: 'x' }] }).code, 'operateur-inconnu');
  });

  test('dépassement des nombres représentables', () => {
    const e = erreurDe({ '*': [1e200, 1e200] });
    assert.equal(e.code, 'depassement');
    assert.match(e.message, /dépasse les nombres représentables/);
  });
});

describe('evaluer : nombres', () => {
  const calcul = (expr) => evaluer(expr);

  test('les calculs sont exacts en décimal, comme dans les applications', () => {
    assert.equal(calcul({ '+': [0.1, 0.2] }), 0.3);
    assert.equal(calcul({ '==': [{ '+': [0.1, 0.2] }, 0.3] }), true);
    assert.equal(calcul({ '-': [0.3, 0.1] }), 0.2);
    assert.equal(calcul({ '*': [19.99, 3] }), 59.97);
    assert.equal(calcul({ '*': [1.15, 100] }), 115);
    assert.equal(calcul({ '*': [0.1, 0.1] }), 0.01);
    assert.equal(calcul({ '/': [0.3, 0.1] }), 3);
    assert.equal(calcul({ '%': [0.3, 0.1] }), 0);
    assert.equal(calcul({ '%': [1, 0.1] }), 0);
    assert.equal(calcul({ '+': [1e21, 1] }), 1e21);
    assert.equal(calcul({ reduce: [[0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], { '+': [{ var: 'accumulator' }, { var: 'current' }] }, 0] }), 1);
    // Taxe de 18 % sur 1 999,99 : 359,9982 exactement.
    assert.equal(calcul({ '/': [{ '*': [1999.99, 18] }, 100] }), 359.9982);
  });

  test('un quotient sans fin est arrondi au nombre le plus proche', () => {
    assert.equal(calcul({ '/': [1, 3] }), 1 / 3);
    assert.equal(calcul({ '/': [2, 3] }), 2 / 3);
    assert.equal(calcul({ '/': [10, 3] }), 10 / 3);
    assert.equal(calcul({ '/': [-1, 3] }), -1 / 3);
    assert.equal(calcul({ '/': [1, 7] }), 1 / 7);
  });

  test('pas de zéro négatif', () => {
    for (const expr of [{ '-': [0] }, { '*': [-5, 0] }, { '/': [0, -5] }, { '%': [-6, 3] }, { '+': [-0.5, 0.5] }]) {
      assert.ok(Object.is(calcul(expr), 0), JSON.stringify(expr));
    }
  });

  test('cat écrit les nombres en entier, sans exposant', () => {
    assert.equal(calcul({ cat: [1e21, ' ', 1.5e-7, ' ', -0.25, ' ', 100, ' ', 0] }), '1000000000000000000000 0.00000015 -0.25 100 0');
  });

  test('égalité et comparaison portent sur la valeur', () => {
    assert.equal(calcul({ '==': [{ '*': [0.1, 3] }, 0.3] }), true);
    assert.equal(calcul({ '<': [{ '+': [0.1, 0.2] }, 0.3] }), false);
    assert.equal(calcul({ in: [{ '+': [0.1, 0.2] }, [0.3]] }), true);
  });
});

describe('evaluer : textes', () => {
  test('substr compte en caractères, pas en unités UTF-16', () => {
    const cle = '\u{1D11E}'; // clé de sol, hors du plan de base
    assert.equal(evaluer({ substr: [`a${cle}b`, 1, 1] }), cle);
    assert.equal(evaluer({ substr: [`a${cle}b`, -1] }), 'b');
  });

  test('les textes se comparent dans l\'ordre des points de code', () => {
    assert.equal(evaluer({ '<': ['�', '\u{1D11E}'] }), true);
    assert.equal(evaluer({ '<': ['Z', 'a'] }), true);
    assert.equal(evaluer({ '<': ['z', 'é'] }), true);
  });

  test('la nature d\'une chaîne se lit à sa forme', () => {
    // Une date qui n'existe pas et une heure hors bornes sont de simples textes.
    assert.equal(evaluer({ '<': ['2027-02-30', '2027-03-01'] }), false);
    assert.equal(evaluer({ '<': ['2027-02-28', '2027-03-01'] }), true);
    assert.equal(evaluer({ '<': ['25:00', '26:00'] }), true);
    assert.equal(evaluer({ '==': ['08:30', '08:30:00'] }), true);
    assert.equal(evaluer({ '<': ['08:30', '08:30:01'] }), true);
    // Une date-heure sans décalage est un instant, lu dans le fuseau de l'application.
    assert.equal(evaluer({ '==': ['2027-01-11T09:00', '2027-01-11T08:00:00Z'] }, { fuseau: 'Africa/Porto-Novo' }), true);
    assert.equal(evaluer({ '==': ['2027-01-11T09:00', '2027-01-11T09:00:00Z'] }, { fuseau: 'Africa/Dakar' }), true);
  });
});

// ---------------------------------------------------------------- règles nommées

describe('evaluer : opérateur rule', () => {
  const REGLES = {
    capaciteMax: { expr: { '<=': [{ var: 'participants' }, { var: 'salle.capacite' }] } },
    auMoins: { expr: { '>=': [{ var: 'participants' }, { var: 'seuil' }] } },
    grandeReunion: { expr: { rule: ['auMoins', { seuil: 50 }] } },
    maintenant: { expr: { now: [] } },
    total: { expr: { '+': [{ var: 'participants' }, { var: 'supplement' }] } },
    pasDeChevauchement: { toImplement: true },
    sansValeur: { expr: undefined },
  };
  const appels = [];
  /** Registre d'essai : (ref, params, contexte) => valeur, comme celui que fournira le moteur d'exécution. */
  const regles = (ref, params, contexte) => {
    appels.push({ ref, params, contexte });
    if (!Object.hasOwn(REGLES, ref)) throw new Error(`règle inconnue : « ${ref} »`);
    const regle = REGLES[ref];
    if (regle.toImplement) throw Object.assign(new Error('aucune implémentation fournie'), { code: 'not-implemented' });
    if (regle.expr === undefined) return undefined;
    return evaluer(regle.expr, { ...contexte, params });
  };
  const reservation = { id: 'r1', participants: 8, salle: { id: 's1', capacite: 12 } };

  test('la règle est évaluée sur l\'enregistrement courant', () => {
    assert.equal(evaluer({ rule: 'capaciteMax' }, { donnees: reservation, regles }), true);
    assert.equal(evaluer({ rule: ['capaciteMax'] }, { donnees: { ...reservation, participants: 15 }, regles }), false);
    assert.equal(evaluer({ rule: 'capaciteMax' }, { donnees: { ...reservation, participants: null }, regles }), false);
    assert.equal(evaluer({ and: [{ '==': [{ var: 'salle' }, 's1'] }, { rule: 'capaciteMax' }] }, { donnees: reservation, regles }), true);
  });

  test('les paramètres sont des expressions, évaluées avant l\'appel', () => {
    appels.length = 0;
    const expr = { rule: ['auMoins', { seuil: { '/': [{ var: 'salle.capacite' }, 2] } }] };
    assert.equal(evaluer(expr, { donnees: reservation, regles }), true); // 8 >= 6
    assert.deepEqual(appels[0].params, { seuil: 6 });
    assert.equal(evaluer(expr, { donnees: { ...reservation, participants: 5 }, regles }), false);
    // Un paramètre vide reste un paramètre : il masque l'attribut de même nom.
    assert.equal(evaluer({ rule: ['auMoins', { seuil: { var: 'inconnu' } }] }, { donnees: { ...reservation, seuil: 1 }, regles }), false);
  });

  test('la fonction regles reçoit le nom, les paramètres et le contexte de l\'appel', () => {
    appels.length = 0;
    const utilisateur = { enregistrement: { id: 'a1' }, roles: ['demandeur'] };
    evaluer({ rule: ['auMoins', { seuil: 5 }] }, { donnees: reservation, regles, horloge: '2027-01-10T23:30:00Z', fuseau: 'Africa/Dakar', utilisateur, params: { seuil: 100 } });
    const [{ ref, params, contexte }] = appels;
    assert.equal(ref, 'auMoins');
    assert.deepEqual(params, { seuil: 5 });
    assert.equal(contexte.donnees, reservation);
    assert.equal(contexte.fuseau, 'Africa/Dakar');
    assert.equal(contexte.utilisateur, utilisateur);
    assert.equal(contexte.regles, regles);
    assert.ok(contexte.horloge instanceof Date);
    assert.equal(contexte.horloge.toISOString(), '2027-01-10T23:30:00.000Z');
  });

  test('les paramètres de l\'appelant ne fuient pas dans la règle, ni ceux de la règle chez l\'appelant', () => {
    // L'appelant a un paramètre « seuil » de 100 ; la règle reçoit 5 : 8 >= 5.
    assert.equal(evaluer({ rule: ['auMoins', { seuil: 5 }] }, { donnees: reservation, regles, params: { seuil: 100 } }), true);
    // Sans paramètre donné à la règle, « seuil » y est vide même si l'appelant en a un.
    assert.equal(evaluer({ rule: 'auMoins' }, { donnees: reservation, regles, params: { seuil: 1 } }), false);
    // Après l'appel, l'appelant retrouve ses paramètres.
    assert.deepEqual(evaluer([{ rule: ['auMoins', { seuil: 5 }] }, { var: 'seuil' }], { donnees: reservation, regles, params: { seuil: 100 } }), [true, 100]);
  });

  test('une règle peut en appeler une autre', () => {
    assert.equal(evaluer({ rule: 'grandeReunion' }, { donnees: { participants: 80 }, regles }), true);
    assert.equal(evaluer({ rule: 'grandeReunion' }, { donnees: { participants: 20 }, regles }), false);
  });

  test('dans un opérateur de liste, la règle porte sur l\'élément', () => {
    const salle = {
      id: 's1',
      reservations: [
        { id: 'r1', participants: 8, salle: { id: 's1', capacite: 12 } },
        { id: 'r2', participants: 15, salle: { id: 's1', capacite: 12 } },
      ],
    };
    assert.deepEqual(evaluer({ filter: [{ var: 'reservations' }, { rule: 'capaciteMax' }] }, { donnees: salle, regles }), [salle.reservations[0]]);
    assert.deepEqual(evaluer({ map: [{ var: 'reservations' }, { rule: ['auMoins', { seuil: 10 }] }] }, { donnees: salle, regles }), [false, true]);
  });

  test('l\'horloge reste la même dans les règles appelées', () => {
    assert.equal(evaluer({ '==': [{ now: [] }, { rule: 'maintenant' }] }, { regles }), true);
    assert.equal(evaluer({ rule: 'maintenant' }, { regles, horloge: '2027-01-10T23:30:00Z' }), '2027-01-10T23:30:00.000Z');
  });

  test('if, and et or n\'appellent que les règles dont ils ont besoin', () => {
    const contexte = { donnees: reservation, regles };
    appels.length = 0;
    assert.equal(evaluer({ or: [true, { rule: 'capaciteMax' }] }, contexte), true);
    assert.equal(evaluer({ and: [false, { rule: 'capaciteMax' }] }, contexte), false);
    assert.equal(evaluer({ if: [true, 'oui', { rule: 'capaciteMax' }] }, contexte), 'oui');
    assert.equal(evaluer({ if: [false, { rule: 'pasDeChevauchement' }, 'non'] }, contexte), 'non');
    assert.equal(appels.length, 0);
    assert.equal(evaluer({ or: [false, { rule: 'capaciteMax' }] }, contexte), true);
    assert.equal(appels.length, 1);
  });

  test('une règle sans valeur rend null', () => {
    assert.equal(evaluer({ rule: 'sansValeur' }, { regles }), null);
  });

  test('sans fonction regles, l\'opérateur rule échoue', () => {
    const e = erreurDe({ and: [true, { rule: 'capaciteMax' }] }, { donnees: reservation });
    assert.equal(e.code, 'regle-sans-registre');
    assert.deepEqual(e.chemin, ['and', 1]);
    assert.match(e.message, /la règle « capaciteMax » ne peut pas être évaluée/);
  });

  test('une règle à implémenter sans implémentation : erreur not-implemented', () => {
    const e = erreurDe({ and: [true, { rule: 'pasDeChevauchement' }] }, { donnees: reservation, regles });
    assert.equal(e.code, 'not-implemented');
    assert.deepEqual(e.chemin, ['and', 1]);
    assert.equal(e.message, 'la règle « pasDeChevauchement » a échoué : aucune implémentation fournie');
    assert.equal(e.cause.code, 'not-implemented');
  });

  test('une règle inconnue, ou qui échoue, fait échouer l\'évaluation', () => {
    const e = erreurDe({ rule: 'inconnue' }, { regles });
    assert.equal(e.code, 'regle-en-echec');
    assert.match(e.message, /la règle « inconnue » a échoué : règle inconnue/);
    // L'erreur levée dans l'expression d'une règle garde son code ; le chemin désigne l'appel de la règle.
    const interne = erreurDe({ and: [true, { rule: ['total', { supplement: 'dix' }] }] }, { donnees: reservation, regles });
    assert.equal(interne.code, 'type-operande');
    assert.deepEqual(interne.chemin, ['and', 1]);
    assert.match(interne.message, /la règle « total » a échoué : « \+ » attend des nombres, pas le texte "dix"/);
    assert.ok(interne.cause instanceof ErreurEvaluation);
    assert.deepEqual(interne.cause.chemin, []);
    // Une comparaison ne lève jamais d'erreur : entre natures différentes, elle est fausse.
    assert.equal(evaluer({ rule: ['auMoins', { seuil: 'dix' }] }, { donnees: reservation, regles }), false);
  });

  test('appel mal formé', () => {
    for (const expr of [{ rule: [42] }, { rule: ['r', 'pas un objet'] }, { rule: ['r', {}, 'de trop'] }, { rule: null }]) {
      const e = erreurDe(expr, { regles });
      assert.equal(e.code, 'arite-operateur', JSON.stringify(expr));
      assert.match(e.message, /« rule » attend le nom d'une règle/);
    }
  });
});

// ---------------------------------------------------------------- sous-ensemble traduisible en requête

describe('operateursNonTraduisibles', () => {
  test('rend une liste vide pour un filtre traduisible', () => {
    const filtres = [
      true,
      null,
      'texte',
      { '==': [{ var: 'statut' }, 'VALIDEE'] },
      { '<=': [{ today: [] }, { var: 'jour' }, '2027-01-31'] },
      { and: [{ '!=': [{ var: 'salle.type.code' }, 'REU'] }, { or: [{ hasRole: ['gestionnaire'] }, { '==': [{ var: 'demandeur' }, { currentUser: [] }] }] }] },
      { in: [{ var: 'statut' }, ['SOUMISE', 'VALIDEE', null]] },
      { in: [{ var: 'demandeur' }, [{ currentUser: [] }, 'a3']] },
      { in: ['comité', { var: 'objet' }] },
      { '!': [{ '!!': [{ var: 'salle' }] }] },
      { '>': [{ var: 'debut' }, { now: null }] },
      { hasRole: 'gestionnaire' },
      { rule: 'mesReservations' },
      { rule: ['rh-socle:dansMaStructure', { agent: { var: 'demandeur' }, depuis: { today: [] } }] },
      { var: ['statut'] },
    ];
    for (const filtre of filtres) assert.deepEqual(operateursNonTraduisibles(filtre), [], JSON.stringify(filtre));
  });

  test('signale chaque opérateur hors du sous-ensemble, avec son chemin', () => {
    const filtre = {
      and: [
        { '>': [{ hoursBetween: [{ var: 'debut' }, { var: 'fin' }] }, 2] },
        { some: [{ var: 'lignes' }, { '>': [{ var: 'quantite' }, 0] }] },
        { '==': [{ '+': [{ var: 'participants' }, 1] }, 10] },
      ],
    };
    assert.deepEqual(operateursNonTraduisibles(filtre), [
      { op: 'hoursBetween', chemin: ['and', 0, '>', 0] },
      { op: 'some', chemin: ['and', 1] },
      { op: '+', chemin: ['and', 2, '==', 0] },
    ]);
  });

  test('tous les opérateurs hors de la liste sont signalés', () => {
    const traduisibles = new Set(['var', '==', '===', '!=', '!==', '<', '<=', '>', '>=', 'in', 'and', 'or', '!', '!!', 'today', 'now', 'currentUser', 'hasRole', 'rule', 'startOf', 'endOf', 'datePart']);
    for (const nom of [...OPERATEURS_STANDARD, ...Object.keys(op)]) {
      if (nom === 'var' || nom === 'in' || nom === 'hasRole') continue; // formes contrôlées plus bas
      const hors = operateursNonTraduisibles({ [nom]: [] });
      assert.deepEqual(hors, traduisibles.has(nom) ? [] : [{ op: nom, chemin: [] }], nom);
    }
  });

  test('formes non traduisibles d\'un opérateur admis', () => {
    // var : avec valeur par défaut, ou l'enregistrement entier.
    assert.deepEqual(operateursNonTraduisibles({ '==': [{ var: ['participants', 0] }, 0] }), [{ op: 'var', chemin: ['==', 0] }]);
    assert.deepEqual(operateursNonTraduisibles({ '!!': [{ var: '' }] }), [{ op: 'var', chemin: ['!!', 0] }]);
    assert.deepEqual(operateursNonTraduisibles({ var: { var: 'champ' } }), [{ op: 'var', chemin: [] }]);
    // startOf, endOf, datePart : calculés avant la requête, donc sans rien lire de l'enregistrement.
    for (const mot of ['startOf', 'endOf', 'datePart']) {
      assert.deepEqual(operateursNonTraduisibles({ '==': [{ var: 'jour' }, { [mot]: ['month', { today: [] }] }] }), [], mot);
      assert.deepEqual(operateursNonTraduisibles({ '==': [{ [mot]: ['month', { var: 'jour' }] }, 1] }), [{ op: mot, chemin: ['==', 0] }], mot);
    }
    // in : ni liste littérale ni variable à droite ; liste dont un élément dépend de l'enregistrement.
    assert.deepEqual(operateursNonTraduisibles({ in: ['x', { cat: ['a', 'b'] }] }), [{ op: 'in', chemin: [] }, { op: 'cat', chemin: ['in', 1] }]);
    assert.deepEqual(operateursNonTraduisibles({ in: [{ var: 'statut' }, [{ var: 'ancienStatut' }, 'VALIDEE']] }), [{ op: 'in', chemin: [] }]);
    assert.deepEqual(operateursNonTraduisibles({ in: [{ var: 'statut' }] }), [{ op: 'in', chemin: [] }]);
    // hasRole : le rôle se lit dans l'expression.
    assert.deepEqual(operateursNonTraduisibles({ hasRole: [{ var: 'role' }] }), [{ op: 'hasRole', chemin: [] }]);
  });

  test('les paramètres d\'une règle sont parcourus', () => {
    assert.deepEqual(operateursNonTraduisibles({ or: [false, { rule: ['r', { p: { '+': [1, 2] }, q: { var: 'statut' } }] }] }), [
      { op: '+', chemin: ['or', 1, 'rule', 1, 'p'] },
    ]);
  });

  test('l\'analyse est syntaxique : elle n\'évalue rien et ne lève pas d\'erreur', () => {
    assert.deepEqual(operateursNonTraduisibles({ inconnu: [{ autre: [] }] }), [{ op: 'inconnu', chemin: [] }, { op: 'autre', chemin: ['inconnu', 0] }]);
    assert.deepEqual(operateursNonTraduisibles({ a: 1, b: { cat: [] } }), []);
    assert.deepEqual(operateursNonTraduisibles([{ cat: [] }]), [{ op: 'cat', chemin: [0] }]);
  });

  test('un filtre traduisible sélectionne en mémoire ce que dit la spécification (valeurs vides comprises)', () => {
    const filtre = { '!': [{ '<=': [{ var: 'participants' }, { var: 'salle.capacite' }] }] };
    assert.deepEqual(operateursNonTraduisibles(filtre), []);
    const enregistrements = [
      { id: 'r1', participants: 8, salle: { id: 's1', capacite: 12 } },
      { id: 'r2', participants: 15, salle: { id: 's1', capacite: 12 } },
      { id: 'r3', participants: null, salle: { id: 's1', capacite: 12 } },
      { id: 'r4', participants: 8, salle: null },
    ];
    assert.deepEqual(enregistrements.filter((e) => estVrai(evaluer(filtre, { donnees: e }))).map((e) => e.id), ['r2', 'r3', 'r4']);
  });
});

// ---------------------------------------------------------------- une seule source de vérité avec src/operateurs.js

describe('opérateurs de la plateforme : implémentations de référence et évaluateur', () => {
  const H = '2027-01-10T23:30:00Z';

  test('currentUser et hasRole font partie de la bibliothèque', () => {
    assert.equal(op.currentUser.arite, 0);
    assert.equal(op.hasRole.arite, 1);
    for (const [nom, d] of Object.entries(op)) {
      assert.ok(d.description && Number.isInteger(d.arite) && typeof d.implementation === 'function', nom);
      assert.ok(Array.isArray(d.contexte) && d.contexte.every((cle) => ['horloge', 'fuseau', 'utilisateur'].includes(cle)), nom);
    }
    const signalements = (expr) => {
      const liste = [];
      parcourirExpression(expr, (type, chemin, details) => liste.push({ type, ...details }));
      return liste;
    };
    assert.deepEqual(signalements({ '==': [{ var: 'demandeur' }, { currentUser: [] }] }), [{ type: 'variable', nom: 'demandeur' }]);
    // hasRole : le rôle écrit en clair est signalé, pour que le renommage d'un rôle le réécrive (conception-parametres.md, section 2).
    assert.deepEqual(signalements({ hasRole: ['gestionnaire'] }), [{ type: 'role', ref: 'gestionnaire' }]);
    assert.deepEqual(signalements({ hasRole: 'gestionnaire' }), [{ type: 'role', ref: 'gestionnaire' }]);
    assert.deepEqual(signalements({ hasRole: [{ var: 'role' }] }), [{ type: 'variable', nom: 'role' }]);
    assert.deepEqual(signalements({ hasRole: [] }), [{ type: 'arite', op: 'hasRole', attendu: 1, obtenu: 0 }]);
    assert.deepEqual(signalements({ currentUser: ['x'] }), [{ type: 'arite', op: 'currentUser', attendu: 0, obtenu: 1 }]);
  });

  test('l\'évaluateur rend ce que rendent les implémentations de référence', () => {
    const utilisateur = { enregistrement: { id: 'a1' }, roles: ['demandeur'] };
    for (const fuseau of ['UTC', 'Africa/Dakar', 'Africa/Porto-Novo', 'Europe/Paris', 'America/New_York', 'Asia/Kolkata']) {
      const contexte = { horloge: H, fuseau, utilisateur };
      assert.equal(evaluer({ today: [] }, contexte), op.today.implementation(new Date(H), fuseau), fuseau);
      assert.equal(evaluer({ today: [] }, contexte), op.today.implementation(H, fuseau), fuseau);
      assert.equal(evaluer({ now: [] }, contexte), op.now.implementation(new Date(H)), fuseau);
      for (const [debut, fin] of [['2027-01-10T23:30:00Z', '2027-01-11T00:30:00Z'], ['2027-03-27T23:00:00Z', '2027-03-28T22:00:00Z'], ['2027-01-10', '2027-01-10T23:30:00Z'], ['2027-01-11T09:00', '2027-01-11T09:00:00Z']]) {
        assert.equal(evaluer({ daysBetween: [debut, fin] }, contexte), op.daysBetween.implementation(debut, fin, fuseau), `${fuseau} ${debut}`);
        if (lireInstant(debut, fuseau) !== null) {
          assert.equal(evaluer({ hoursBetween: [debut, fin] }, contexte), op.hoursBetween.implementation(debut, fin, fuseau), `${fuseau} ${debut}`);
        }
      }
    }
    assert.equal(evaluer({ currentUser: [] }, { utilisateur }), op.currentUser.implementation(utilisateur));
    assert.equal(evaluer({ hasRole: ['demandeur'] }, { utilisateur }), op.hasRole.implementation('demandeur', utilisateur));
    assert.equal(op.currentUser.implementation(undefined), null);
    assert.equal(op.hasRole.implementation('demandeur', undefined), false);
    // Les rôles sont une liste : un texte n'est pas fouillé comme une sous-chaîne.
    assert.equal(op.hasRole.implementation('gest', { roles: 'gestionnaire' }), false);
    assert.equal(evaluer({ hasRole: ['demandeur'] }, { utilisateur: { enregistrement: null } }), false);
  });

  test('sans fuseau, les implémentations prennent celui du serveur ; l\'évaluateur prend UTC', () => {
    const serveur = fuseauDuServeur();
    verifierFuseau(serveur);
    assert.equal(op.today.implementation(new Date(H)), op.today.implementation(new Date(H), serveur));
    assert.equal(op.daysBetween.implementation('2027-01-10T23:30:00Z', '2027-01-11T00:30:00Z'), op.daysBetween.implementation('2027-01-10T23:30:00Z', '2027-01-11T00:30:00Z', serveur));
    assert.equal(evaluer({ today: [] }, { horloge: H }), op.today.implementation(new Date(H), 'UTC'));
    assert.match(op.today.implementation(), /^\d{4}-\d{2}-\d{2}$/);
    assert.match(op.now.implementation(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  test('today suit le fuseau', () => {
    assert.equal(op.today.implementation(H, 'Africa/Dakar'), '2027-01-10');
    assert.equal(op.today.implementation(H, 'Africa/Porto-Novo'), '2027-01-11');
    assert.equal(op.today.implementation('2027-07-14T22:30:00Z', 'Europe/Paris'), '2027-07-15');
    assert.throws(() => op.today.implementation('demain', 'UTC'), TypeError);
    assert.throws(() => op.today.implementation(H, 'Mars/Olympus'), RangeError);
  });

  test('hoursBetween et daysBetween : valeurs vides et arguments refusés', () => {
    assert.equal(op.hoursBetween.implementation(null, '2027-01-11T09:00:00Z', 'UTC'), null);
    assert.equal(op.hoursBetween.implementation('2027-01-11T09:00:00Z', undefined, 'UTC'), null);
    assert.equal(op.daysBetween.implementation(null, null, 'UTC'), null);
    assert.equal(op.hoursBetween.implementation(new Date(Date.UTC(2027, 0, 11, 9)), new Date(Date.UTC(2027, 0, 11, 10, 30)), 'UTC'), 1.5);
    assert.equal(op.daysBetween.implementation(new Date(Date.UTC(2027, 0, 10, 23, 30)), '2027-01-11', 'Africa/Porto-Novo'), 0);
    assert.throws(() => op.hoursBetween.implementation('2027-01-10', '2027-01-11', 'UTC'), TypeError);
    assert.throws(() => op.daysBetween.implementation(1, '2027-01-11', 'UTC'), TypeError);
    assert.throws(() => op.hasRole.implementation(5, { roles: [] }), TypeError);
  });
});

describe('lecture des dates, des instants et des heures', () => {
  const utc = (...champs) => Date.UTC(...champs);

  test('lireDate : numéro du jour d\'une date qui existe', () => {
    assert.equal(lireDate('1970-01-01'), 0);
    assert.equal(lireDate('1970-01-02'), 1);
    assert.equal(lireDate('2027-01-10'), utc(2027, 0, 10) / 86_400_000);
    assert.equal(lireDate('2028-02-29') - lireDate('2028-02-28'), 1);
    assert.equal(lireDate('0001-01-01'), -719162);
    for (const pasUneDate of ['2027-02-30', '2027-02-29', '2027-13-01', '2027-00-10', '2027-1-5', '27-01-10', '2027-01-10T09:00:00Z', 'abc', '', 20270110, null, undefined]) {
      assert.equal(lireDate(pasUneDate), null, String(pasUneDate));
    }
  });

  test('lireInstant : millisecondes depuis 1970, quel que soit le décalage écrit', () => {
    const neufHeures = utc(2027, 0, 11, 9);
    for (const ecriture of ['2027-01-11T09:00:00Z', '2027-01-11T09:00Z', '2027-01-11T09:00:00.000Z', '2027-01-11T10:00:00+01:00', '2027-01-11T10:00:00+0100', '2027-01-11T04:00:00-05:00', '2027-01-11T14:30:00+05:30', '2027-01-11T09:00:00+00:00']) {
      assert.equal(lireInstant(ecriture), neufHeures, ecriture);
    }
    assert.equal(lireInstant('2027-01-11T09:00:00.250Z'), neufHeures + 250);
    assert.equal(lireInstant('2027-01-11T09:00:00.5Z'), neufHeures + 500);
    for (const pasUnInstant of ['2027-01-11', '2027-02-30T09:00:00Z', '2027-01-11T24:00:00Z', '2027-01-11T09:60:00Z', '2027-01-11T09:00:00+25:00', '2027-01-11 09:00:00', '09:00:00', 'abc', 0, null, undefined]) {
      assert.equal(lireInstant(pasUnInstant), null, String(pasUnInstant));
    }
  });

  test('lireInstant : sans décalage, l\'heure est lue dans le fuseau', () => {
    assert.equal(lireInstant('2027-01-11T09:00:00'), utc(2027, 0, 11, 9));
    assert.equal(lireInstant('2027-01-11T09:00', 'Africa/Dakar'), utc(2027, 0, 11, 9));
    assert.equal(lireInstant('2027-01-11T09:00', 'Africa/Porto-Novo'), utc(2027, 0, 11, 8));
    assert.equal(lireInstant('2027-07-14T09:00', 'Europe/Paris'), utc(2027, 6, 14, 7));
    assert.equal(lireInstant('2027-01-11T09:00', 'America/New_York'), utc(2027, 0, 11, 14));
    assert.equal(lireInstant('2027-01-11T09:00', 'Asia/Kolkata'), utc(2027, 0, 11, 3, 30));
    assert.equal(lireInstant('2027-01-11T09:00:00.125', 'Africa/Porto-Novo'), utc(2027, 0, 11, 8) + 125);
  });

  test('lireInstant : autour d\'un changement d\'heure, comme java.time', () => {
    // Passage à l'heure d'été à Paris, le 28 mars 2027 : 02:30 n'existe pas, l'heure est décalée d'une heure (03:30, UTC+2).
    assert.equal(lireInstant('2027-03-28T02:30:00', 'Europe/Paris'), utc(2027, 2, 28, 1, 30));
    assert.equal(lireInstant('2027-03-28T01:59:59', 'Europe/Paris'), utc(2027, 2, 28, 0, 59, 59));
    assert.equal(lireInstant('2027-03-28T03:00:00', 'Europe/Paris'), utc(2027, 2, 28, 1));
    // Retour à l'heure d'hiver, le 31 octobre 2027 : 02:30 existe deux fois, on retient le premier passage (UTC+2).
    assert.equal(lireInstant('2027-10-31T02:30:00', 'Europe/Paris'), utc(2027, 9, 31, 0, 30));
    assert.equal(lireInstant('2027-10-31T03:00:00', 'Europe/Paris'), utc(2027, 9, 31, 2));
    assert.equal(lireInstant('2027-10-31T01:30:00', 'Europe/Paris'), utc(2027, 9, 30, 23, 30));
  });

  test('lireHeure : millisecondes depuis minuit', () => {
    assert.equal(lireHeure('00:00'), 0);
    assert.equal(lireHeure('08:30'), 30_600_000);
    assert.equal(lireHeure('08:30:00'), 30_600_000);
    assert.equal(lireHeure('23:59:59'), 86_399_000);
    assert.equal(lireHeure('08:30:15.5'), 30_615_500);
    for (const pasUneHeure of ['24:00', '08:60', '8:30', '08:30:60', '2027-01-10', 'abc', 830, null]) {
      assert.equal(lireHeure(pasUneHeure), null, String(pasUneHeure));
    }
  });

  test('dateDansFuseau : date d\'un instant dans un fuseau', () => {
    const soir = utc(2027, 0, 10, 23, 30);
    assert.equal(dateDansFuseau(soir), '2027-01-10');
    assert.equal(dateDansFuseau(soir, 'Africa/Dakar'), '2027-01-10');
    assert.equal(dateDansFuseau(soir, 'Africa/Porto-Novo'), '2027-01-11');
    assert.equal(dateDansFuseau(utc(2027, 0, 11, 3), 'America/New_York'), '2027-01-10');
    assert.equal(dateDansFuseau(utc(2026, 11, 31, 23, 30), 'Europe/Paris'), '2027-01-01');
    assert.equal(dateDansFuseau(utc(2028, 1, 29, 12), 'Africa/Dakar'), '2028-02-29');
  });

  test('verifierFuseau : nom IANA connu, sinon RangeError en français', () => {
    for (const fuseau of ['UTC', 'Africa/Dakar', 'Africa/Porto-Novo', 'Europe/Paris', fuseauDuServeur()]) verifierFuseau(fuseau);
    for (const inconnu of ['Mars/Olympus', '', 12, null, undefined]) {
      assert.throws(() => verifierFuseau(inconnu), (e) => e instanceof RangeError && /fuseau horaire inconnu/.test(e.message), String(inconnu));
    }
  });
});
