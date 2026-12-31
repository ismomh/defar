// Changements sensibles d'une proposition (maquette UX-C ; src/sensibles.js) : une mutation par cas, sur le projet
// d'épreuve du cloisonnement, avec ce que l'analyste doit lire avant et après.
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { clonerEspace, ouvrirEspace } from '../src/espace.js';
import { preparerProposition } from '../src/assistant/outils.js';
import { masquerProposition } from '../src/assistant/scenarios.js';
import { entraine, releverSensibles } from '../src/sensibles.js';

const EXEMPLES = fileURLToPath(new URL('../examples/', import.meta.url));
const CATALOGUE = `${EXEMPLES}catalogue`;
const M = 'modules/acces';
let espace;
before(() => { espace = ouvrirEspace(`${EXEMPLES}epreuve-cloisonnement`, { catalogue: CATALOGUE }); });

/** Relevé après une mutation directe des fichiers : { mutation(fichiers) } → changements sensibles. */
function apres(mutation) {
  const e = clonerEspace(espace);
  mutation((f) => e.fichiers.get(f), e.fichiers);
  return releverSensibles(espace, e);
}
const une = (mutation) => { const r = apres(mutation); assert.equal(r.length, 1, JSON.stringify(r, null, 1)); return r[0]; };
const roles = (lire) => lire(`${M}/roles.json`).roles;
const cycle = (lire) => lire(`${M}/features/demander-materiel/workflow.json`);
const accord = (lire) => cycle(lire).approvals.accord;
const scenarios = (lire) => lire([...espace.fichiers.keys()].find((f) => f.endsWith('demander-materiel/scenarios.json'))).scenarios;

describe('changements sensibles : portée et droits', () => {
  test('portée élargie, réduite, retirée', () => {
    const r = une((l) => { roles(l)['responsable-materiel'].scope = 'all'; });
    assert.equal(r.etiquette, 'Portée élargie');
    assert.equal(r.titre, `« ${espace.fichiers.get(`${M}/roles.json`).roles['responsable-materiel'].label} » voit toutes les structures`);
    assert.equal(r.avant, 'Sa structure de rattachement et des structures qui en dépendent.');
    assert.equal(r.apres, 'Toutes les structures, y compris les enregistrements sans structure.');
    assert.equal(une((l) => { roles(l)['responsable-materiel'].scope = 'structure'; }).etiquette, 'Portée réduite');
    assert.equal(une((l) => { roles(l)['responsable-materiel'].scope = { level: 'SITE' }; }).etiquette, 'Portée modifiée');
    assert.equal(une((l) => { delete roles(l)['controleur-materiel'].scope; }).sens, 'moins');
  });
  test('condition de rattachement levée', () => {
    const r = une((l) => { delete roles(l)['demandeur-nord'].for; });
    assert.equal(r.etiquette, 'Portée élargie');
    assert.equal(r.apres, 'Toute personne qui porte ce rôle.');
  });
  test('droits élargis, retirés, filtre levé', () => {
    const plus = une((l) => { roles(l)['controleur-materiel'].entities.Equipement = { access: 'write', history: true }; });
    assert.equal(plus.etiquette, 'Droit élargi');
    assert.match(plus.titre, /peut modifier « Équipement »$/);
    assert.equal(plus.avant, 'Lecture, avec la lecture des modifications (anciennes valeurs comprises).');
    assert.equal(une((l) => { roles(l)['controleur-materiel'].entities.Equipement = { access: 'write' }; }).sens, 'autre', 'écrire en plus, lire le journal en moins');
    const journal = une((l) => { roles(l)['responsable-materiel'].entities.Equipement = { access: 'read', history: true }; });
    assert.equal(journal.etiquette, 'Droit élargi');
    const moins = une((l) => { delete roles(l)['controleur-materiel'].entities.Equipement; });
    assert.equal(moins.etiquette, 'Droit retiré');
    assert.equal(moins.apres, 'Aucun accès.');
    const [nom, r] = Object.entries(espace.fichiers.get(`${M}/roles.json`).roles).find(([, x]) => Object.values(x.entities).some((d) => d.filter));
    const entite = Object.keys(r.entities).find((e) => r.entities[e].filter);
    assert.equal(une((l) => { delete roles(l)[nom].entities[entite].filter; }).sens, 'plus');
  });
  test('lecture du journal des modifications : accordée, retirée', () => {
    const plus = une((l) => { roles(l)['responsable-materiel'].entities.Equipement = { access: 'read', history: true }; });
    assert.match(plus.titre, / lit les modifications de « Équipement »$/);
    const moins = une((l) => { roles(l)['controleur-materiel'].entities.Equipement = 'read'; });
    assert.equal(moins.etiquette, 'Droit retiré');
    assert.match(moins.titre, / ne lit plus les modifications de « Équipement »$/);
  });
  test('trace retirée : sur l\'objet et sur ses lignes, dites chacune ; une trace ajoutée n\'est pas signalée', () => {
    const entites = (l) => l(`${M}/domain.json`).entities;
    const r = une((l) => { delete entites(l).Equipement.behaviors.history; });
    assert.deepEqual([r.nature, r.etiquette, r.titre], ['trace', 'Trace retirée', 'Les modifications de « Équipement » ne sont plus suivies']);
    assert.equal(r.apres, 'Plus aucune trace. Celles déjà écrites ne se lisent plus.');
    const lignes = apres((l) => { delete entites(l).DemandeMateriel.behaviors.history; });
    assert.equal(lignes.length, 2, JSON.stringify(lignes));
    assert.deepEqual(new Set(lignes.map((x) => x.ref.nom)), new Set(['DemandeMateriel', 'LigneMateriel']));
    // Les lignes gardent leur propre trace : elles restent suivies.
    assert.equal(apres((l) => { delete entites(l).DemandeMateriel.behaviors.history; entites(l).LigneMateriel.behaviors = { ...entites(l).LigneMateriel.behaviors, history: true }; }).length, 1);
    assert.deepEqual(apres((l) => { entites(l).DemandeAcces.behaviors = { history: true }; }), []);
  });
  test('rôle applicatif : un rôle réuni en plus, un autre retiré', () => {
    const r = apres((l) => { l('app.json').roles.agent.includes = ['acces:demandeur-nord', 'acces:controleur-materiel']; });
    assert.deepEqual(r.map((x) => x.sens), ['plus', 'moins']);
  });
  test('un droit sur ce que la proposition crée n\'est pas signalé', () => {
    const e = clonerEspace(espace);
    e.fichiers.get(`${M}/domain.json`).entities.Nouvelle = { label: { singular: 'Nouvelle' }, attributes: {} };
    e.fichiers.get(`${M}/roles.json`).roles['controleur-materiel'].entities.Nouvelle = 'write';
    assert.deepEqual(releverSensibles(espace, e), []);
  });
});

describe('changements sensibles : conditions et délais', () => {
  const regle = (l) => l(`${M}/features/demander-acces/rules.json`).rules.prevenanceRespectee;
  test('règle assouplie par un « ou », durcie par un « et », supprimée', () => {
    const r = une((l) => { const x = regle(l); x.expr = { or: [{ '==': [{ var: 'motif' }, 'x'] }, x.expr] }; });
    assert.equal(r.etiquette, 'Règle assouplie');
    assert.equal(r.titre, 'La règle « Délai de prévenance respecté » est assouplie');
    assert.match(r.avant, /^Nombre de jours entre aujourd'hui et .+ ≥ la valeur du paramètre « .+ »\.$/);
    assert.deepEqual(apres((l) => { const x = regle(l); x.expr = { and: [{ '!!': [{ var: 'motif' }] }, x.expr] }; }), [], 'rien de plus n\'est accepté');
    assert.equal(une((l) => { delete l(`${M}/features/demander-acces/rules.json`).rules.prevenanceRespectee; }).apres, 'La règle n\'existe plus.');
    assert.deepEqual(apres((l) => { regle(l).label = 'Autre libellé'; }), []);
  });
  test('valeur d\'un paramètre, contrôle d\'un attribut', () => {
    const r = une((l) => { l(`${M}/settings.json`).settings.delaiPrevenance.default = 0; });
    assert.equal(r.nature, 'valeur');
    assert.match(r.apres, /^Valeur 0/);
    const c = une((l) => { const e = l(`${M}/domain.json`).entities.DemandeAcces; const a = Object.values(e.attributes).find((x) => x.required === true); delete a.required; });
    assert.equal(c.avant, 'Obligatoire.');
    assert.equal(c.apres, 'Aucun contrôle sur ce point.');
  });
  test('nombre de lignes au plus : relevé ou retiré, des listes refusées passeront ; abaissé, rien', () => {
    const depart = ouvrirEspace(`${EXEMPLES}epreuve-documents`, { catalogue: CATALOGUE });
    const avec = (n) => {
      const e = clonerEspace(depart);
      const r = e.fichiers.get('modules/materiel/domain.json').entities.DemandeSortie.relations.complements;
      if (n === null) delete r.maxItems; else r.maxItems = n;
      return releverSensibles(depart, e).map((x) => [x.avant, x.apres]);
    };
    assert.deepEqual(avec(20), [['Au plus 10 lignes.', 'Au plus 20 lignes.']]);
    assert.deepEqual(avec(null), [['Au plus 10 lignes.', 'Aucun contrôle sur ce point.']]);
    assert.deepEqual(avec(5), []);
  });
  test('entraînement de deux conditions, sur leur forme', () => {
    const p = { '>=': [{ var: 'n' }, 5] };
    assert.ok(entraine(p, { '>=': [{ var: 'n' }, 3] }));
    assert.ok(!entraine({ '>=': [{ var: 'n' }, 3] }, p));
    assert.ok(entraine({ and: [p, { var: 'x' }] }, { or: [{ var: 'y' }, p] }));
    assert.ok(!entraine(p, { '<=': [{ var: 'n' }, 9] }));
  });
});

describe('changements sensibles : circuits', () => {
  test('étape retirée, approbateur changé, délai retiré', () => {
    const e = clonerEspace(espace);
    const w = e.fichiers.get(`${M}/features/demander-materiel/workflow.json`);
    w.approvals.accord.steps.push({ label: 'Contrôleur', approver: { role: 'controleur-materiel' } });
    const [r, ...reste] = releverSensibles(e, espace);
    assert.deepEqual(reste, []);
    assert.equal(r.etiquette, 'Circuit allégé');
    assert.match(r.titre, /perd l'étape « Contrôleur »$/);
    assert.deepEqual(releverSensibles(espace, e), [], 'une étape de plus n\'est pas signalée');
    assert.equal(une((l) => { accord(l).steps[0].approver = { role: 'controleur-materiel' }; }).etiquette, 'Circuit modifié');
    const d = une((l) => { accord(l).steps[0].timeout = 'P9D'; });
    assert.deepEqual([d.etiquette, d.avant, d.apres], ['Délai modifié', '5 jours.', '9 jours.']);
  });
  test('approbation de sa propre demande, étape sautée, transition sans approbation', () => {
    assert.match(une((l) => { accord(l).allowSelfApproval = true; }).titre, /décider de sa propre demande$/);
    assert.match(une((l) => { accord(l).onNoApprover = 'skip'; }).titre, /saute une étape/);
    assert.match(une((l) => { delete cycle(l).transitions.find((t) => t.id === 'accorder').approval; }).titre, /ne demande plus d'approbation$/);
  });
  test('remplacement d\'un approbateur absent : admis, élargi, réservé à un rôle ; gestion confiée à un rôle', () => {
    assert.deepEqual(accord((f) => espace.fichiers.get(f)).delegation, { role: 'responsable-materiel' });
    const tous = une((l) => { accord(l).delegation = true; });
    assert.deepEqual([tous.etiquette, tous.apres], ['Circuit allégé', 'Tout utilisateur qu\'il choisit.']);
    assert.match(tous.titre, /admet n'importe quel remplaçant$/);
    assert.equal(une((l) => { accord(l).delegation = { role: 'controleur-materiel' }; }).etiquette, 'Circuit modifié');
    const sans = clonerEspace(espace);
    delete accord((f) => sans.fichiers.get(f)).delegation;
    assert.deepEqual(releverSensibles(espace, sans), [], 'un remplacement qui n\'est plus admis n\'est pas signalé');
    assert.match(releverSensibles(sans, espace)[0].titre, /admet qu'un approbateur absent soit remplacé$/);
    const role = une((l) => { l(`${M}/roles.json`).roles.superviseur.replacements = 'write'; });
    assert.equal(role.etiquette, 'Droit élargi');
  });
  test('rôles d\'une transition', () => {
    assert.equal(une((l) => { cycle(l).transitions[0].roles.push('controleur-materiel'); }).etiquette, 'Droit élargi');
  });
});

describe('changements sensibles : scénarios', () => {
  test('attente modifiée, attente ajoutée, scénario supprimé', () => {
    const s = espace.fichiers.get([...espace.fichiers.keys()].find((f) => f.endsWith('demander-materiel/scenarios.json'))).scenarios;
    const i = s.findIndex((x) => x.steps.some((y) => y.expect?.awaiting));
    const k = s[i].steps.findIndex((y) => y.expect?.awaiting);
    const r = une((l) => { scenarios(l)[i].steps[k].expect.awaiting = ['personne-inconnue']; });
    assert.equal(r.etiquette, 'Attente modifiée');
    assert.notEqual(r.avant, r.apres);
    assert.equal(une((l) => { scenarios(l)[i].steps.splice(k, 1); }).apres, 'L\'étape n\'existe plus.');
    assert.equal(une((l) => { scenarios(l).splice(i, 1); }).etiquette, 'Vérification retirée');
    const sansAttente = s.findIndex((x) => x.steps.some((y) => !y.expect));
    if (sansAttente >= 0) assert.deepEqual(apres((l) => { scenarios(l)[sansAttente].steps.find((y) => !y.expect).expect = { can: ['x'] }; }), []);
  });
});

describe('changements sensibles dans une proposition', () => {
  const proposer = (operations) => preparerProposition(espace, { demande: 'x', perimetre: [{ module: 'acces' }], operations });
  test('la ligne porte le signalement et son détail ; une ligne ordinaire n\'en a pas', async () => {
    const p = await proposer([
      { op: 'ajouterAttribut', module: 'acces', entite: 'DemandeAcces', attribut: 'urgente', definition: { type: 'boolean', label: 'Urgente', default: false } },
      { op: 'definirPortee', module: 'acces', role: 'responsable-materiel', portee: 'all' },
    ]);
    assert.deepEqual(p.lignes.map((l) => l.signalements.includes('sensible')), [false, true]);
    assert.equal(p.lignes[0].sensibles, undefined);
    assert.equal(p.lignes[1].sensibles[0].nature, 'portee');
  });
  test('un renommage n\'est pas sensible, et ne cache pas la ligne suivante', async () => {
    const p = await proposer([
      { op: 'renommer', genre: 'role', module: 'acces', ancien: 'responsable-materiel', nouveau: 'responsable-moyens' },
      { op: 'definirPortee', module: 'acces', role: 'responsable-moyens', portee: 'all' },
    ]);
    assert.deepEqual(p.lignes.map((l) => l.signalements.includes('sensible')), [false, true]);
  });
  // Limite 9 : ce rôle naît dans la proposition, mais les personnes qui le recevront, elles, existaient avant.
  const NEUF = [
    { op: 'ajouterRole', module: 'acces', role: 'archiviste', label: 'Archiviste', entites: { DemandeAcces: 'read' } },
    { op: 'exporter', module: 'acces', genre: 'role', element: 'archiviste' },
  ];
  const reunir = (role) => ({ op: 'modifierRoleApplication', role, inclure: ['acces:archiviste'] });
  test('un rôle né dans la proposition, réuni dans un rôle applicatif qui existait, est signalé', async () => {
    const [nom, def] = Object.entries(espace.fichiers.get('app.json').roles)[0];
    const p = await proposer([...NEUF, reunir(nom)]);
    const [s, ...reste] = p.lignes.at(-1).sensibles ?? [];
    assert.deepEqual(reste, []);
    assert.equal(s.etiquette, 'Droit élargi');
    assert.equal(s.titre, `« ${def.label} » réunit aussi le rôle « Archiviste »`);
    assert.deepEqual(p.lignes.slice(0, 2).map((l) => l.sensibles), [undefined, undefined], 'créer le rôle n\'ouvre rien à personne');
  });
  test('réuni dans un rôle applicatif né dans la même proposition, il ne l\'est pas', async () => {
    const p = await proposer([...NEUF, { op: 'ajouterRoleApplication', role: 'archives', label: 'Archives', inclut: ['acces:archiviste'] }]);
    assert.deepEqual(p.lignes.flatMap((l) => l.sensibles ?? []), []);
  });
  test('un scénario tenu à l\'écart ne passe ni à l\'assistant ni à la page exportée', () => {
    const e = clonerEspace(espace);
    const f = [...e.fichiers.keys()].find((x) => x.endsWith('demander-materiel/scenarios.json'));
    e.fichiers.get(f).scenarios[0].holdout = true;
    const b = clonerEspace(e);
    b.fichiers.get(f).scenarios.shift();
    const sensibles = releverSensibles(e, b);
    assert.equal(sensibles[0].tenu, true);
    assert.deepEqual(masquerProposition({ lignes: [{ changements: [], sensibles }] }, e, b).lignes[0].sensibles, []);
  });
});
