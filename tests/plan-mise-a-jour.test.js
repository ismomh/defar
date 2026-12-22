// Plan de mise à jour (src/mise-a-jour/plan.js ; docs/conception-mise-a-jour.md, M3) : chaque cas change une seule
// chose dans un modèle résolu et doit produire exactement les lignes attendues.
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appliquerOperations } from '../src/edition.js';
import { ouvrirEspace, systemeDeFichiers } from '../src/espace.js';
import { calculerPlan, renommagesDepuis } from '../src/mise-a-jour/plan.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';

const EXEMPLES = fileURLToPath(new URL('../examples', import.meta.url));
const CATALOGUE = join(EXEMPLES, 'catalogue');
const modeleDe = async (nom, options = {}) => resoudreProjet(await chargerProjet(join(EXEMPLES, nom), { catalogue: CATALOGUE, ...options })).modele;
const modeles = {};
before(async () => { for (const n of ['gestion-salles', 'conges', 'epreuve-cloisonnement', 'epreuve-documents', 'epreuve-primitives']) modeles[n] = await modeleDe(n); });

/** Lignes du plan (code, effet, élément) après un changement du modèle. */
function plan(nom, changer, renommages) {
  const apres = structuredClone(modeles[nom]);
  changer(apres);
  return calculerPlan({ avant: modeles[nom], apres, renommages }).lines;
}
const codes = (lignes) => lignes.map((l) => `${l.effect} ${l.code}`);
const SALLE = 'reservations:Salle';
const RESERVATION = 'reservations:Reservation';
const renommerMembre = (e, m, ancien, nouveau) => { const { [ancien]: x, ...reste } = m.entities[e].members; m.entities[e].members = { ...reste, [nouveau]: { ...x, name: nouveau } }; };
const trace = (genre, ancien, nouveau, entite, module = 'reservations') => ({ genre, module, ...(entite ? { entite } : {}), ancien, nouveau });

test('un modèle inchangé ne donne aucune ligne, sur tous les exemples', async () => {
  for (const nom of readdirSync(EXEMPLES).filter((n) => existsSync(join(EXEMPLES, n, 'app.json')))) {
    const m = await modeleDe(nom);
    assert.deepEqual(calculerPlan({ avant: m, apres: structuredClone(m) }).lines, [], nom);
  }
});

describe('un changement, ses lignes', () => {
  const membre = (f) => (m) => f(m.entities[SALLE].members);
  const circuit = (m) => m.workflows[0].approvals['circuit-validation'];
  const CAS = [
    ['champ facultatif ajouté', membre((x) => { x.etage = { kind: 'attribute', type: 'integer', name: 'etage', label: 'Étage' }; }), ['automatic membre-ajoute']],
    ['champ obligatoire ajouté', membre((x) => { x.etage = { kind: 'attribute', type: 'integer', name: 'etage', label: 'Étage', required: true }; }), ['decision membre-obligatoire-ajoute']],
    ['champ retiré', membre((x) => { delete x.localisation; }), ['decision membre-retire']],
    ['champ devenu obligatoire', membre((x) => { x.localisation.required = true; }), ['decision devenu-obligatoire']],
    ['champ devenu facultatif', membre((x) => { delete x.capacite.required; }), ['none devenu-facultatif']],
    ['champ devenu unique', membre((x) => { x.localisation.unique = true; }), ['decision devenu-unique']],
    ['type changé : une seule question', membre((x) => { x.capacite = { ...x.capacite, type: 'text', maxLength: 5 }; }), ['decision type-change']],
    ['cible d\'une relation changée', membre((x) => { x.type.target = 'rh-socle:Structure'; }), ['decision cible-changee']],
    ['borne et libellé', membre((x) => { x.capacite.min = 2; x.capacite.label = 'Places'; }), ['none controle-change']],
    ['libellé seul', membre((x) => { x.capacite.label = 'Places'; }), []],
    ['propriété inconnue du plan', membre((x) => { x.capacite.nouveaute = true; }), ['decision changement-non-reconnu']],
    ['entité retirée', (m) => { delete m.entities['reservations:TypeSalle']; delete m.entities[SALLE].members.type; }, ['decision entite-retiree', 'decision membre-retire']],
    ['entité ajoutée', (m) => { m.entities['reservations:Etage'] = { ...structuredClone(m.entities['reservations:TypeSalle']), name: 'Etage', label: { singular: 'Étage' } }; }, ['automatic entite-ajoutee']],
    ['suppression logique retirée', (m) => { m.entities[SALLE].behaviors.softDelete = false; }, ['decision suppression-logique-retiree']],
    ['unicité à plusieurs champs', (m) => { m.entities[SALLE].constraints = [...m.entities[SALLE].constraints, { rule: 'unique', fields: ['capacite', 'localisation'] }]; }, ['decision unicite-ajoutee']],
    ['visa ajouté', (m) => { circuit(m).steps.splice(1, 0, { label: 'Sécurité', approver: { user: 'x' } }); }, ['decision circuit-change'], /visa ajouté : « Sécurité »/],
    ['visa retiré', (m) => { circuit(m).steps.pop(); }, ['decision circuit-change'], /visa retiré/],
    ['visas échangés', (m) => { circuit(m).steps.reverse(); }, ['decision circuit-change'], /ordre des visas/],
    ['approbateur changé à libellé égal', (m) => { circuit(m).steps[0].approver = { user: 'x' }; }, ['decision circuit-change'], /même approbateur/],
    ['vote changé', (m) => { circuit(m).mode = 'parallel'; }, ['decision circuit-change'], /règles de décision/],
    ['circuit renommé pour l\'écran', (m) => { circuit(m).label = 'Autre'; }, []],
    ['action à visas retirée', (m) => { m.workflows[0].transitions = m.workflows[0].transitions.filter((t) => t.id !== 'valider'); }, ['decision circuit-change', 'none cycle-change'], /n'existe plus/],
    ['action à visas partie d\'ailleurs', (m) => { m.workflows[0].transitions.find((t) => t.id === 'valider').from = ['BROUILLON']; }, ['decision circuit-change', 'none cycle-change'], /ne part plus de « Soumise »/],
    ['état sans sortie', (m) => { m.workflows[0].transitions = m.workflows[0].transitions.filter((t) => !t.from.includes('BROUILLON')); }, ['decision etat-sans-sortie', 'none cycle-change'], /« Brouillon »/],
    ['écran modifié', (m) => { Object.values(m.screens)[0].title = 'Autre'; }, ['none screens-changes'], /^1 écran change\.$/],
  ];
  for (const [nom, changer, attendu, texte] of CAS) {
    test(nom, () => {
      const lignes = plan('gestion-salles', changer);
      assert.deepEqual(codes(lignes), attendu);
      if (texte) assert.match(lignes[0].text, texte);
    });
  }

  test('état et code retirés ou ajoutés', () => {
    const lignes = plan('gestion-salles', (m) => {
      const etats = m.enums[m.entities[RESERVATION].members.statut.enum];
      etats.values = [...etats.values.filter((v) => v.code !== 'REJETEE'), { code: 'SUSPENDUE', label: 'Suspendue' }];
    });
    assert.deepEqual(codes(lignes), ['decision etat-retire', 'automatic code-ajoute']);
    assert.match(lignes[0].text, /^L'état « .+ » de « .+ » est retiré : où vont/);
  });

  test('paramètre resserré, retiré ; minuteur et service', () => {
    assert.deepEqual(codes(plan('conges', (m) => { Object.values(m.settings)[0].max = 20; })), ['automatic setting-change']);
    assert.deepEqual(codes(plan('conges', (m) => { m.settings = {}; m.timers[0].fingerprint = 'autre'; m.services = {}; })), ['automatic setting-retire', 'automatic timer-change', 'automatic service-retire']);
  });

  test('cloisonnement ajouté, retiré, changé', () => {
    const cle = Object.keys(modeles['epreuve-cloisonnement'].entities).find((k) => modeles['epreuve-cloisonnement'].entities[k].behaviors.dataScope?.length === 1);
    assert.deepEqual(codes(plan('epreuve-cloisonnement', (m) => { delete m.entities[cle].behaviors.dataScope; })), ['none entite-decloisonnee']);
    assert.deepEqual(codes(plan('epreuve-cloisonnement', (m) => { m.entities[cle].behaviors.dataScope = ['autre', 'structure']; })), ['decision cloisonnement-change']);
    const sans = structuredClone(modeles['epreuve-cloisonnement']);
    delete sans.entities[cle].behaviors.dataScope;
    assert.deepEqual(codes(calculerPlan({ avant: sans, apres: modeles['epreuve-cloisonnement'] }).lines), ['decision entite-cloisonnee']);
  });

  test('gabarit changé : une décision s\'il est produit par un cycle de vie, rien à décider sinon', () => {
    const changer = (m) => { Object.values(m.documents)[0].template = { resource: 'autre' }; };
    assert.deepEqual(codes(plan('epreuve-documents', changer)), ['decision document-change']);
    const sans = structuredClone(modeles['epreuve-documents']);
    for (const t of sans.workflows.flatMap((w) => w.transitions)) t.onComplete = t.onComplete.filter((a) => !a.produce);
    const apres = structuredClone(sans);
    changer(apres);
    assert.deepEqual(codes(calculerPlan({ avant: sans, apres }).lines), ['none document-change']);
  });

  test('nombre de lignes au plus changé : un contrôle, rien à décider ; les données gardent leurs lignes', () => {
    const borne = (n) => (m) => { m.entities['materiel:DemandeSortie'].members.complements.maxItems = n; };
    assert.deepEqual(codes(plan('epreuve-documents', borne(5))), ['none controle-change']);
  });
  test('un changement venu d\'un module du catalogue dit d\'où il vient', () => {
    const lignes = plan('gestion-salles', (m) => { m.modules['rh-socle'].version = '9.0.0'; m.entities['rh-socle:Agent'].members.grade2 = { kind: 'attribute', type: 'text', name: 'grade2', label: 'Grade' }; });
    assert.deepEqual(codes(lignes), ['automatic membre-ajoute', 'none module-du-catalogue']);
    assert.match(lignes[0].module, /^rh-socle \S+ → 9\.0\.0$/);
  });
});

describe('renommages', () => {
  test('sans trace, un renommage est une perte possible ; avec elle, les valeurs suivent', () => {
    const changer = (m) => renommerMembre(SALLE, m, 'localisation', 'emplacement');
    assert.deepEqual(codes(plan('gestion-salles', changer)), ['decision membre-retire', 'automatic membre-ajoute']);
    const [ligne, ...reste] = plan('gestion-salles', changer, [trace('membre', 'localisation', 'emplacement', 'Salle')]);
    assert.deepEqual([ligne.code, ligne.from, ligne.element, reste.length], ['membre-renomme', `${SALLE}.localisation`, `${SALLE}.emplacement`, 0]);
  });

  test('chaîne, noms échangés, nom réutilisé', () => {
    const suivre = (changer, renommages) => plan('gestion-salles', changer, renommages).map((l) => [l.code, l.from ?? null, l.element]);
    const r = (a, b) => trace('membre', a, b, 'Salle');
    assert.deepEqual(suivre((m) => renommerMembre(SALLE, m, 'localisation', 'lieu'), [r('localisation', 'emplacement'), r('emplacement', 'lieu')]), [['membre-renomme', `${SALLE}.localisation`, `${SALLE}.lieu`]]);
    assert.deepEqual(suivre((m) => { renommerMembre(SALLE, m, 'localisation', 't'); renommerMembre(SALLE, m, 'capacite', 'localisation'); renommerMembre(SALLE, m, 't', 'capacite'); }, [r('localisation', 't'), r('capacite', 'localisation'), r('t', 'capacite')]).sort(),
      [['membre-renomme', `${SALLE}.capacite`, `${SALLE}.localisation`], ['membre-renomme', `${SALLE}.localisation`, `${SALLE}.capacite`]]);
    // « capacite » supprimé, puis « localisation » renommé « capacite » : deux éléments, pas un.
    assert.deepEqual(suivre((m) => { delete m.entities[SALLE].members.capacite; renommerMembre(SALLE, m, 'localisation', 'capacite'); }, [r('localisation', 'capacite')]),
      [['membre-retire', null, `${SALLE}.capacite`], ['membre-renomme', `${SALLE}.localisation`, `${SALLE}.capacite`]]);
  });

  test('par l\'opération renommer, un renommage ne donne que sa ligne : ni circuit changé, ni document changé', async () => {
    const CAS = [
      ['epreuve-documents', { genre: 'membre', module: 'materiel', entite: 'DemandeSortie', ancien: 'beneficiaire', nouveau: 'pourQui' }],
      ['epreuve-documents', { genre: 'membre', module: 'materiel', entite: 'DemandeSortie', ancien: 'complements', nouveau: 'annexes' }],
      ['epreuve-documents', { genre: 'membre', module: 'materiel', entite: 'LigneComplement', ancien: 'quantite', nouveau: 'nombre' }],
      ['epreuve-documents', { genre: 'membre', module: 'materiel', entite: 'Specimen', ancien: 'image', nouveau: 'visuel' }],
      ['epreuve-documents', { genre: 'document', module: 'materiel', ancien: 'bon-de-sortie', nouveau: 'bon-sortie' }],
      ['conges', { genre: 'parametre', module: 'conges', ancien: 'seuilValidationDrh', nouveau: 'seuilDrh' }],
      ['conges', { genre: 'membre', module: 'conges', entite: 'DemandeConge', ancien: 'agent', nouveau: 'personne' }],
      ['conges', { genre: 'entite', module: 'conges', ancien: 'DemandeConge', nouveau: 'Conge' }],
      ['epreuve-cloisonnement', { genre: 'membre', module: 'acces', entite: 'Equipement', ancien: 'structure', nouveau: 'site' }],
    ];
    for (const [nom, cible] of CAS) {
      const { espace } = appliquerOperations(ouvrirEspace(join(EXEMPLES, nom), { catalogue: CATALOGUE }), [{ op: 'renommer', ...cible }]);
      const apres = await modeleDe(nom, { fs: systemeDeFichiers(espace) });
      const lignes = calculerPlan({ avant: modeles[nom], apres, renommages: [trace(cible.genre, cible.ancien, cible.nouveau, cible.entite, cible.module)] }).lines;
      assert.deepEqual(lignes.filter((l) => l.effect === 'decision').map((l) => l.text), [], `${nom} : ${cible.ancien}`);
      // Un minuteur qui parcourt l'entité renommée a une autre empreinte : le socle le reprogramme, le plan le dit.
      assert.deepEqual(lignes.filter((l) => l.effect === 'automatic' && l.code !== 'timer-change').map((l) => Boolean(l.from)), [true], `${nom} : ${cible.ancien}`);
    }
  });

  test('seuls comptent les renommages faits depuis la version en service', () => {
    const [a, b] = [trace('membre', 'x', 'y', 'Salle'), trace('membre', 'y', 'x', 'Salle')];
    assert.deepEqual(renommagesDepuis([a], [a, b, a]), [b, a]);
    assert.deepEqual(renommagesDepuis([], [a]), [a]);
  });
});
