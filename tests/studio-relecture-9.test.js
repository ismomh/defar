// Corrections après la relecture de l'étape 9 du chantier 14 (docs/conception-studio-echelle.md, notes de réalisation,
// « Étape 9 : corrections après relecture ») : un cas par remarque qui touche au code.
// Les parcours : clients/studio/e2e/.
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { lireExpression, REPLI_MAQUETTES } from '../src/maquettes/lecture.js';
import { libellesColonnes, valeurDuChemin } from '../src/maquettes/ecran.js';
import { entitesRenommees, vuesMetier } from '../src/studio/vues.js';
import { apercuUtilisateur, modeleResolu, revueParEcran } from '../src/studio/apercu.js';
import { composantsReserves } from '../src/studio/etiquettes.js';
import { ficheElement } from '../src/studio/fiches.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { indexDuModele } from '../src/studio/index-modele.js';
import { matriceDesRolesApplicatifs } from '../src/studio/vues-droits.js';
import { pageDeRevue } from '../src/studio/revue.js';
import * as S from '../src/studio/interface.js';
import { PROPOSITIONS } from './studio-echelle/banc.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const PROJETS = ['gestion-salles', 'suivi-achats', 'conges', 'epreuve-primitives', 'guichet-epreuve', 'epreuve-cloisonnement'];
const ouvrir = (exemple) => ouvrirEspace(join(racine, 'examples', exemple), { catalogue: CATALOGUE });
const sansPourquoi = (ops) => ops.map(({ pourquoi, ...o }) => o);
const proposition = (projet, nom) => appliquerOperations(ouvrir(projet), sansPourquoi(PROPOSITIONS[projet][nom].operations));

describe('relecture de l\'étape 9 : revue et aperçu', () => {
  test('remarque 1 : un renommage d\'entité est une seule fiche « Renommée », pas une entité retirée et une autre ajoutée', () => {
    const avant = ouvrir('guichet-epreuve');
    const { espace: apres, journal } = proposition('guichet-epreuve', 'renommage');
    // Avec le journal (revue d'une proposition, relecture d'un brouillon) : la fiche de la nouvelle entité, marquée.
    const v = vuesMetier(avant, apres, { journal });
    const touchees = v.entites.filter((e) => ['FicheAgent', 'DossierAgent'].includes(e.entite));
    assert.deepEqual(touchees.map((e) => [e.entite, e.nature, e.ancien]), [['DossierAgent', 'renommage', 'FicheAgent']]);
    // Sans journal (deux états seuls), une entité au même contenu, nom mis à part, est reconnue aussi.
    assert.deepEqual([...(entitesRenommees(avant, apres).get('guichet') ?? [])], [['DossierAgent', 'FicheAgent']]);
    // Les résumés : une ligne « Renommage », aucune entité retirée ni ajoutée.
    const resumes = comparer(avant, apres, { journal }).map((c) => c.resume);
    assert.match(resumes[0], /^Renommage de l'entité « FicheAgent » en « DossierAgent »/);
    assert.ok(!resumes.some((r) => /Suppression de l'entité|Ajout de l'entité/.test(r)), resumes.join('\n'));
    // La page de revue exportée : la carte de l'entité dit le renommage.
    const html = pageDeRevue({ app: { label: 'Guichet' }, proposition: { id: 'p1', statut: 'en attente', lignes: [], perimetre: [], valide: true, introduites: [], corrigees: [] }, vues: v, apercu: null, date: '2026-12-09T12:00:00.000Z' });
    assert.ok(html.includes('Renommé'), 'marque « Renommé »');
    assert.ok(html.includes('renommée : guichet:FicheAgent → guichet:DossierAgent'));
  });

  test('remarque 2 : persona par défaut, le premier pour qui l\'écran modifié se rend (alerte « Clôture » : Hugo Perrin)', async () => {
    const e = ouvrir('epreuve-cloisonnement');
    const { espace: apres } = appliquerOperations(e, [{ op: 'remplacer', fichier: 'modules/acces/features/demander-acces/screens/demande-detail.json', chemin: '/content/5/alert/roles', valeur: ['chef-securite-nord'] }]);
    const a = await apercuUtilisateur(e, apres, { catalogue: CATALOGUE });
    assert.equal(a.persona, 'hugo');
    assert.deepEqual(a.ecrans.map((x) => x.ref), ['acces:demande-detail']);
    // Remarque 6 : vu par un persona qui n'a pas le rôle, chaque composant masqué est nommé avec ses rôles.
    const lea = await apercuUtilisateur(e, apres, { catalogue: CATALOGUE, persona: 'lea' });
    const masques = lea.ecrans[0].conditions.filter((c) => c.sorte === 'roles' && c.composant);
    assert.deepEqual(masques.map((c) => [c.composant, c.roles.map((r) => r.label)]), [['Alerte « Clôture »', ['Chef sécurité du site Nord']], ['Bouton « Clore »', ['Responsable du site Nord']]]);
    assert.equal(lea.ecrans[0].masques.roles, masques.length);
    assert.ok(masques.every((c) => c.masque && /: réservé à .+ \(non affiché ici\)$/.test(c.texte)));
  });

  test('remarque 2 : « Le voient aussi » nomme d\'abord ceux pour qui l\'écran se rend', () => {
    assert.equal(S.phraseVoientAussi({ rendus: ['Awa'], autres: ['Awa', 'Moussa'] }), 'Pour le voir rendu : Awa. Le voient aussi, sans page à montrer : Moussa.');
    assert.equal(S.phraseVoientAussi({ autres: ['Moussa'] }), 'Le voient aussi : Moussa.');
  });

  test('remarque 5 : la revue exportée dit les rôles des personas par leur libellé, jamais par leur clé', async () => {
    const avant = ouvrir('guichet-epreuve');
    const { espace: apres } = proposition('guichet-epreuve', 'renommage');
    const r = await revueParEcran(avant, apres, { catalogue: CATALOGUE });
    const modele = await modeleResolu(apres, CATALOGUE);
    const vus = r.ecrans.map((e) => e.vuPar).filter((p) => p.roles?.length);
    assert.ok(vus.length > 0);
    for (const p of vus) assert.deepEqual(p.rolesLibelles, p.roles.map((x) => modele.roles[x]?.label ?? x));
    const html = pageDeRevue({ app: { label: 'Guichet' }, proposition: { id: 'p1', statut: 'en attente', lignes: [], perimetre: [], valide: true, introduites: [], corrigees: [] }, vues: null, apercu: r, date: '2026-12-09T12:00:00.000Z' });
    const p = vus[0];
    assert.ok(html.includes(`tel que le voit ${p.label} (${p.rolesLibelles.join(', ')})`.replaceAll("'", '&#39;')), p.label);
    assert.ok(!p.roles.some((x) => x !== modele.roles[x]?.label && html.includes(`(${x})`)), 'aucune clé de rôle entre parenthèses');
  });

  test('remarque 6 : composantsReserves nomme chaque composant masqué et ses rôles', () => {
    const contenu = [{ tabs: { content: [{ tab: { label: 'À traiter', roles: ['m:valideur'], content: [{ button: { label: 'Valider' } }] } }, { tab: { label: 'Toutes' } }] } }, { button: { label: 'Clore', roles: ['m:chef', 'm:adjoint'] } }];
    assert.deepEqual(composantsReserves(contenu, ['m:adjoint']), [{ composant: 'Onglet « À traiter »', roles: ['m:valideur'] }]);
    assert.deepEqual(composantsReserves(contenu, []).map((x) => x.composant), ['Onglet « À traiter »', 'Bouton « Clore »'], 'un composant retiré emporte ses enfants');
  });

  test('remarque 8 : un écran d\'entrée est « utilisé par » la fonctionnalité dont le menu y mène', () => {
    const e = ouvrir('gestion-salles');
    const f = ficheElement(e, { sorte: 'ecran', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservation-list' }, { index: indexDesUtilisations(e) });
    assert.deepEqual(f.utilisePar.map((l) => [l.sorte, l.nom, l.causes]), [['fonctionnalite', 'reserver-salle', ['ecran']]]);
  });
});

describe('relecture de l\'étape 9 : phrase d\'une expression', () => {
  let guichet;
  let achats;
  before(async () => {
    guichet = await modeleResolu(ouvrir('guichet-epreuve'), CATALOGUE);
    achats = await modeleResolu(ouvrir('suivi-achats'), CATALOGUE);
  });
  const regle = (modele, ref) => lireExpression(modele.rules[ref].expr, { modele, entite: modele.rules[ref].entity });

  test('remarque 3 : comptage par reduce, « est vide » et « est renseigné », négation d\'une condition', () => {
    assert.equal(regle(guichet, 'personnel:voyageursRenseignes'), 'nombre de Voyageurs dépasse 0');
    assert.equal(regle(guichet, 'guichet:formulairesReserves'), 'Site réservé est renseigné');
    assert.equal(regle(achats, 'achats:devisManquant'), 'Total est au moins 1\u202f000\u202f000 et Devis est vide');
    assert.equal(regle(guichet, 'sante:sansRisqueQuestionnaireAccesSite'), 'non (Fièvre ces sept derniers jours ou Contact récent avec une personne malade ou Autres symptômes)');
  });

  test('remarque 3 : daysBetween, hoursBetween, map, missing, min et somme ; jamais de variable de reduce dite seule', () => {
    const ctx = { modele: achats, entite: 'achats:DemandeAchat' };
    const e = achats.entities['achats:DemandeAchat'];
    const [date] = Object.entries(e.members).find(([, m]) => m.type === 'date') ?? [];
    assert.ok(date, 'une date sur la demande d\'achat');
    const libelle = e.members[date].label;
    assert.equal(lireExpression({ '>=': [{ daysBetween: [{ today: [] }, { var: date }] }, 5] }, ctx), `nombre de jours entre aujourd'hui et ${libelle} est au moins 5`);
    assert.equal(lireExpression({ '<': [{ hoursBetween: [{ now: [] }, { var: date }] }, 48] }, ctx), `nombre d'heures entre maintenant et ${libelle} est inférieur à 48`);
    assert.equal(lireExpression({ missing: [date] }, ctx), `${libelle} est vide`);
    const [liste, rel] = Object.entries(e.members).find(([, m]) => m.kind === 'relation' && m.relation === 'oneToMany') ?? [];
    assert.ok(liste, 'une relation multiple sur la demande d\'achat');
    const cible = achats.entities[rel.target];
    const [num, mn] = Object.entries(cible.members).find(([, m]) => ['integer', 'decimal', 'money'].includes(m.type)) ?? [];
    assert.ok(num);
    assert.equal(lireExpression({ '>': [{ reduce: [{ var: liste }, { '+': [{ var: 'accumulator' }, 1] }, 0] }, 2] }, ctx), `nombre de ${rel.label} dépasse 2`);
    assert.equal(lireExpression({ '>': [{ reduce: [{ var: liste }, { '+': [{ var: 'accumulator' }, { var: `current.${num}` }] }, 0] }, 2] }, ctx), `somme de ${mn.label} des ${rel.label} dépasse 2`);
    const t = lireExpression({ some: [{ map: [{ var: liste }, { var: num }] }, { '>': [{ var: '' }, 0] }] }, ctx);
    assert.doesNotMatch(t, /accumulator|current|[{}[\]"]/, t);
  });

  test('remarque 3 : une seule sous-expression illisible donne la phrase de repli pour l\'expression entière', () => {
    const ctx = { modele: achats, entite: 'achats:DemandeAchat' };
    assert.equal(lireExpression({ and: [{ '>': [{ var: 'total' }, 0] }, { inconnu: [1] }] }, ctx), REPLI_MAQUETTES);
    assert.equal(lireExpression({ '>': [{ reduce: [{ var: 'lignes' }, { cat: [{ var: 'accumulator' }, { var: 'current' }] }, ''] }, 0] }, ctx), REPLI_MAQUETTES);
    assert.equal(lireExpression({ '==': [{ var: 'accumulator' }, 1] }, ctx), REPLI_MAQUETTES, 'variable de reduce hors de son reduce');
    // Les conditions des six projets : aucune phrase hybride (variable de reduce, accolade, nom d'opérateur).
    for (const m of [guichet, achats]) {
      for (const [ref, r] of Object.entries(m.rules)) {
        if (r.kind !== 'expr') continue;
        const t = lireExpression(r.expr, { modele: m, entite: r.entity });
        assert.ok(t === REPLI_MAQUETTES || !/accumulator|current|[{}[\]"]|\b(reduce|map|missing|daysBetween|hoursBetween)\b/.test(t), `${ref} : ${t}`);
      }
    }
  });
});

describe('relecture de l\'étape 9 : rendu des écrans et jargon', () => {
  test('remarque 4 : un champ d\'un enregistrement lié illisible reste vide, jamais son libellé d\'affichage', () => {
    const membres = [{ name: 'agent', kind: 'relation', target: 'rh-socle:Agent', label: 'Agent' }, { name: 'matricule', label: 'Matricule' }];
    const ctx = { source: { lire: () => null }, meta: { entities: { 'rh-socle:Agent': { display: 'nomComplet' } } } };
    assert.equal(valeurDuChemin(ctx, { agent: { id: 'a1', _display: 'Awa Diop' } }, 'agent.matricule', membres), null);
    const lisible = { ...ctx, source: { lire: () => ({ id: 'a1', matricule: 'A001' }) } };
    assert.equal(valeurDuChemin(lisible, { agent: { id: 'a1', _display: 'Awa Diop' } }, 'agent.matricule', membres), 'A001');
  });

  test('remarque 4 : en-tête d\'une colonne de chemin, « Agent › Matricule », sauf pour l\'affichage de l\'objet lié', () => {
    const ctx = { meta: { entities: { 'rh-socle:Agent': { display: 'nomComplet' } } } };
    const agent = { name: 'agent', kind: 'relation', target: 'rh-socle:Agent', label: 'Agent' };
    const colonnes = [{ membres: [{ name: 'objet', label: 'Objet' }] }, { membres: [agent, { name: 'matricule', label: 'Matricule' }] }, { membres: [agent, { name: 'nomComplet', label: 'Nom complet' }] }];
    assert.deepEqual(libellesColonnes(ctx, colonnes), ['Objet', 'Agent › Matricule', 'Agent']);
  });

  test('remarque 10 : horloge du jeu d\'essai au format des dates de l\'application', () => {
    assert.equal(S.horlogeEnClair('2027-01-04T08:00'), '04/01/2027 08:00');
    assert.equal(S.horlogeEnClair('2027-01-04'), '04/01/2027');
    assert.equal(S.horlogeEnClair('demain'), 'demain');
  });

  test('remarque 10 : droits filtrés dits par le libellé de la règle ; entité renommée sans son nom technique', () => {
    const e = ouvrir('guichet-epreuve');
    const fichier = 'modules/guichet/roles.json';
    const valeur = { ...e.fichiers.get(fichier).roles.usager.entities.FicheAgent, access: 'write' };
    const { espace: apres } = appliquerOperations(e, [{ op: 'remplacer', fichier, chemin: '/roles/usager/entities/FicheAgent', valeur }]);
    const texte = comparer(e, apres).map((c) => c.resume).join('\n');
    assert.ok(texte.includes('filtrées par la règle « Ma fiche »'), texte);
    assert.ok(!texte.includes('« maFiche »'), texte);
    // Le filtre changé seul : la règle d'avant et celle d'après par leur libellé.
    const autre = { ...e.fichiers.get(fichier).roles.usager.entities.FicheAgent, filter: { rule: 'formulairesOuverts' } };
    const { espace: apres2 } = appliquerOperations(e, [{ op: 'remplacer', fichier, chemin: '/roles/usager/entities/FicheAgent', valeur: autre }]);
    const texte2 = comparer(e, apres2).map((c) => c.resume).join('\n');
    assert.match(texte2, /filtre : « Ma fiche » → « [^»]+ »/, texte2);
    // Renommage sans journal (deux états seuls) : aucune phrase ne mêle le nom technique d'avant et un libellé.
    const avant = ouvrir('guichet-epreuve');
    const { espace: renomme } = proposition('guichet-epreuve', 'renommage');
    const resumes = comparer(avant, renomme).map((c) => c.resume).join('\n');
    assert.doesNotMatch(resumes, /« guichet:FicheAgent »|« FicheAgent » →/, resumes.slice(0, 2000));
  });

  test('remarque 10 : listes de valeurs de l\'index et affichage d\'une entité par leur libellé', async () => {
    const e = ouvrir('guichet-epreuve');
    const guichet = indexDuModele(e).modules.find((m) => m.nom === 'guichet');
    assert.deepEqual(guichet.enumerations, ['Famille de formulaires', 'Site']);
    const domaine = e.fichiers.get('modules/guichet/domain.json');
    const [nom, def] = Object.entries(domaine.entities).find(([, d]) => typeof d.display === 'string' && d.attributes?.[d.display]?.label && d.attributes[d.display].label !== d.display) ?? [];
    assert.ok(nom, 'une entité dont l\'affichage a un libellé');
    const f = ficheElement(e, { sorte: 'entite', module: 'guichet', nom }, { index: indexDesUtilisations(e) });
    assert.equal(f.affichageLabel, def.attributes[def.display].label);
  });

  test('remarque 11 : un seul ordre des modules, celui de l\'index, dans la matrice des rôles applicatifs', () => {
    for (const p of PROJETS) {
      const e = ouvrir(p);
      const index = indexDuModele(e).modules.map((m) => m.nom);
      const matrice = matriceDesRolesApplicatifs(e).modules.filter((m) => !m.catalogue).map((m) => m.module);
      assert.deepEqual(matrice, index.filter((m) => matrice.includes(m)), p);
    }
  });
});

