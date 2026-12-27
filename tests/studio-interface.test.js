// Studio, direction « Atelier » (docs/design/studio-atelier/) : règles d'interface sans navigateur
// (src/studio/interface.js, module ES importé tel quel : menu latéral, lignes à trancher, confirmation d'un retour en
// arrière), contrastes des jetons du thème, et API servie à la page (aperçu « Ce que verra l'utilisateur »,
// vues des lignes retenues, résumé du projet pour les compteurs du menu). Les parcours dans un navigateur
// sont dans studio.test.js et studio-pages.test.js.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { elementsDeLIndex } from '../src/studio/index-modele.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from './studio-exemple.js';
import * as S from '../src/studio/interface.js';
import { FICHIERS_RACINE, MODULES_CLIENT } from '../src/studio/page.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

// interface.js tel que la page le charge : un module ES, importé tel quel (décision 7 de docs/conception-studio-echelle.md).
/** Résultats comparés après passage par JSON (objets et tableaux simples, sans Set ni prototype). */
const json = (v) => JSON.parse(JSON.stringify(v));

// Proposition d'exemple : quatre lignes dans le périmètre, une hypothèse, une ligne hors de la demande.
const PROPOSITION = {
  statut: 'en attente',
  lignes: [
    { indice: 0, signalements: [] }, { indice: 1, signalements: [] }, { indice: 2, signalements: [] }, { indice: 3, signalements: [] },
    { indice: 4, signalements: ['ajouté par hypothèse'] }, { indice: 5, signalements: ['hors périmètre'] },
  ],
};

describe('menu latéral (wf-sidebar)', () => {
  const projet = { validation: { erreurs: 0, avertissements: 2 }, besoin: { exigences: 18, hypotheses: 22, aConfirmer: 21 }, brouillon: { id: 'b1', etapes: 2 } };
  const propositions = [{ statut: 'en attente' }, { statut: 'en attente' }, { statut: 'acceptée' }];

  test('groupes, icônes, liens et compteurs réels ; l\'entrée active est marquée', () => {
    assert.deepEqual(json(S.itemsMenu({ projet, propositions, conversation: { statut: 'en cours' }, vue: 'revue' })), [
      '# Projet',
      '[grid]Vue d\'ensemble@#/',
      '[edit]Besoin@#/besoin{21 à confirmer}',
      '[home]Application@#/modele/application',
      '# Modèle',
      '[box]Objets gérés@#/modele/objets{0}',
      '[folder]Fonctionnalités@#/modele/regles{0}',
      '[flow]Cycles de vie@#/modele/cycles{0}',
      '[monitor]Écrans@#/modele/ecrans{0}',
      '[shield]Droits@#/modele/droits{0}',
      '[clock]Automatismes@#/modele/automatismes{0}',
      '[settings]Paramètres@#/modele/parametres{0}',
      '# Vérification',
      '[users]Jeu d\'essai@#/modele/essai',
      '[list-check]Scénarios@#/modele/scenarios{0}',
      '[warning]Anomalies@#/anomalies{2}',
      '# Changements',
      '[message]Assistant@#/assistant{en cours}',
      '*[inbox]Propositions@#/propositions{!2}',
      '[git-branch]Brouillon@#/brouillon{2 étapes}',
      '# Livraison',
      '[check]Bon de livraison@#/bon',
      '[upload]Mise en service@#/livrees',
    ]);
    // Sans l'assistant, ni lui ni la liste vide de ses propositions ; une proposition déjà là se lit encore.
    const sans = json(S.itemsMenu({ projet, web: true, assistant: false }));
    assert.ok(!sans.some((x) => /Assistant|Propositions/.test(x)));
    assert.ok(sans.includes('[users]Membres@#/membres') && sans.includes('[copy]Versions publiées@#/versions'));
    assert.ok(json(S.itemsMenu({ projet, propositions, assistant: false })).some((x) => /Propositions/.test(x)));
    // « Saisir une proposition » (du JSON) a quitté le menu au chantier 13 (décision 3), et la liste des propositions
    // n'y mène plus non plus.
    assert.ok(!json(S.itemsMenu({ projet: {}, vue: 'nouvelle' })).some((x) => x.includes('#/nouvelle')));
  });

  test('sans rien à signaler : pas de compteur inventé ; des erreurs passent en pastille d\'alerte', () => {
    const vide = json(S.itemsMenu({ projet: { validation: { erreurs: 0, avertissements: 0 }, besoin: null, brouillon: null }, propositions: [], vue: 'accueil' }));
    assert.equal(vide[1], '*[grid]Vue d\'ensemble@#/');
    const ligne = (items, adresse) => items.find((x) => x.replace(/\{.*\}$/, '').endsWith(`@${adresse}`));
    assert.equal(vide[2], '[edit]Besoin@#/besoin');
    assert.equal(ligne(vide, '#/anomalies'), '[warning]Anomalies@#/anomalies{0}');
    assert.equal(ligne(vide, '#/assistant'), '[message]Assistant@#/assistant');
    assert.equal(ligne(vide, '#/propositions'), '[inbox]Propositions@#/propositions');
    assert.equal(ligne(vide, '#/brouillon'), '[git-branch]Brouillon@#/brouillon');
    assert.equal(ligne(vide, '#/bon'), '[check]Bon de livraison@#/bon');
    // Le compteur du bon : les réserves qui restent à lire, seulement tant qu'il peut encore être signé.
    const entreeDuBon = (bon) => ligne(json(S.itemsMenu({ projet: { bon } })), '#/bon');
    assert.equal(entreeDuBon({ conforme: true, perime: false, enCours: null, lues: 1, total: 5 }), '[check]Bon de livraison@#/bon{4}');
    assert.equal(entreeDuBon({ conforme: true, perime: true, enCours: null, lues: 1, total: 5 }), '[check]Bon de livraison@#/bon');
    const erreurs = json(S.itemsMenu({ projet: { validation: { erreurs: 3, avertissements: 1 } }, vue: 'anomalies' }));
    assert.equal(ligne(erreurs, '#/anomalies'), '*[warning]Anomalies@#/anomalies{!3}');
    assert.equal(ligne(json(S.itemsMenu({ projet: { brouillon: { etapes: 1 } } })), '#/brouillon'), '[git-branch]Brouillon@#/brouillon{1 étape}');
  });

  test('groupe « Modèle » : objets gérés, cycles de vie, écrans et droits, comptés dans le modèle actuel', () => {
    const modeleActuel = {
      validation: { erreurs: 0, avertissements: 0 },
      modules: [
        { entites: [{}, {}, {}], cycles: [{}], fonctionnalites: [{ ecrans: 3 }, { ecrans: 2 }], roles: [{}, {}] },
        { entites: [{}], cycles: [], fonctionnalites: [{ ecrans: 4 }], roles: [{}], automatismes: [{}], reactions: 2 },
      ],
    };
    assert.deepEqual(json(S.comptesModele(modeleActuel)), { objets: 4, cycles: 1, ecrans: 9, droits: 3, fonctionnalites: 3, automatismes: 3, parametres: 0 });
    const items = json(S.itemsMenu({ projet: modeleActuel, vue: 'cycles' }));
    assert.deepEqual(items.slice(4, 10), [
      '# Modèle',
      '[box]Objets gérés@#/modele/objets{4}',
      '[folder]Fonctionnalités@#/modele/regles{3}',
      '*[flow]Cycles de vie@#/modele/cycles{1}',
      '[monitor]Écrans@#/modele/ecrans{9}',
      '[shield]Droits@#/modele/droits{3}',
    ]);
    assert.deepEqual(json(S.comptesModele(null)), { objets: 0, cycles: 0, ecrans: 0, droits: 0, fonctionnalites: 0, automatismes: 0, parametres: 0 });
  });

  test('« Droits » compte les rôles applicatifs s\'il y en a ; « Paramètres » est toujours là (relecture de l\'étape 9 du chantier 13), « Structures » n\'apparaît que si le modèle s\'en sert', () => {
    const modeleActuel = {
      validation: { erreurs: 0, avertissements: 0 },
      rolesApplicatifs: [{ nom: 'agent' }, { nom: 'chef' }],
      vues: { structures: true },
      modules: [{ entites: [], cycles: [], fonctionnalites: [], roles: [{}, {}, {}], parametres: [{ nom: 'delai' }] }],
    };
    assert.deepEqual(json(S.comptesModele(modeleActuel)), { objets: 0, cycles: 0, ecrans: 0, droits: 2, fonctionnalites: 0, automatismes: 0, parametres: 1 });
    const items = json(S.itemsMenu({ projet: modeleActuel, vue: 'structures' }));
    assert.deepEqual(items.slice(9, 13), ['[shield]Droits@#/modele/droits{2}', '[clock]Automatismes@#/modele/automatismes{0}', '*[building]Structures@#/modele/structures', '[settings]Paramètres@#/modele/parametres{1}']);
    const sans = json(S.itemsMenu({ projet: { ...modeleActuel, rolesApplicatifs: [], vues: { structures: false }, modules: [{ ...modeleActuel.modules[0], parametres: [] }] } }));
    assert.equal(sans[9], '[shield]Droits@#/modele/droits{3}');
    assert.equal(sans[11], '[settings]Paramètres@#/modele/parametres{0}');
    assert.ok(!sans.some((x) => /Structures/.test(x)));
  });

  test('wf 0.11 et plus : registre à jour, chaque icône du menu et des vues du studio existe dans wf', () => {
    const registre = JSON.parse(readFileSync(join(racine, 'src/wf-registre.json'), 'utf8'));
    const [majeure, mineure] = registre.version.split('.').map(Number);
    assert.ok(majeure > 0 || mineure >= 11, `registre wf ${registre.version} : le studio a besoin de wf-segmented et du menu repliable (0.11)`);
    for (const c of ['wf-segmented', 'wf-sidebar', 'wf-tabs']) assert.ok(registre.composants[c], c);
    assert.ok(registre.composants['wf-sidebar'].attributs?.collapsible ?? JSON.stringify(registre.composants['wf-sidebar']).includes('collapsible'));
    const items = json(S.itemsMenu({ projet, propositions, vue: 'besoin' }));
    const icones = items.filter((x) => !x.startsWith('#')).map((x) => x.match(/\[(\w[\w-]*)\]/)[1]);
    // Icônes écrites en dur dans les modules du client (attribut icon= ou name=, et lienLigne).
    const source = MODULES_CLIENT.map((m) => readFileSync(join(racine, `src/studio/client/${m}.js`), 'utf8')).join('\n');
    for (const m of source.matchAll(/(?:icon|name)="([a-z][a-z-]*)"/g)) icones.push(m[1]);
    for (const m of source.matchAll(/lienLigne\('[^']*', '([a-z-]+)'/g)) icones.push(m[1]);
    const inconnues = [...new Set(icones)].filter((i) => !registre.icones.includes(i));
    assert.deepEqual(inconnues, [], 'icônes absentes de wf');
    assert.ok(!/wf11|anciennes(?! valeurs)/.test(source), 'plus de mode dégradé pour wf avant 0.11');
  });

  test('libellés protégés : « | », « @ », « { » et les marques de tête restent du texte', () => {
    assert.equal(S.entreeMenu('Achats | ventes @ 2027 {brouillon}'), 'Achats \\| ventes \\@ 2027 \\{brouillon}');
    assert.equal(S.entreeMenu('*Important'), '\\*Important');
    assert.equal(S.entreeMenu('# titre'), '\\# titre');
    assert.equal(S.entreeMenu('[x] case'), '\\[x] case');
    assert.equal(S.entreeMenu('sur\ndeux lignes'), 'sur deux lignes');
  });
});

describe('revue : lignes à trancher', () => {
  test('aucun choix d\'avance : tout reste à trancher, « Tout garder » ne touche pas les lignes signalées', () => {
    const r = S.etatRevue(PROPOSITION);
    assert.equal(r.pret, false);
    assert.equal(r.raison, 'à trancher');
    assert.deepEqual(json(r.points), [4, 5]);
    assert.deepEqual(json(r.enAttente), [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(json(r.retenues), []);
    assert.deepEqual(json(r.composees), [0, 1, 2, 3, 4, 5], 'sans choix, une ligne compte comme gardée dans ce qui se rejoue');
    assert.equal(r.libelle, 'Il reste 6 choix à faire');
    assert.equal(r.attente, '2 à trancher sur 2');
    assert.deepEqual(json(S.toutGarder(PROPOSITION, { 1: 'ecarter' })), { 0: 'garder', 1: 'ecarter', 2: 'garder', 3: 'garder' });
    assert.equal(S.aTrancher({ signalements: ['suppression'] }), true);
    assert.equal(S.aTrancher({ signalements: ['sensible'] }), true);
    assert.equal(S.aTrancher({ signalements: [] }), false);
  });

  test('« Ajouter » reste inactif tant qu\'un choix manque', () => {
    const d = S.toutGarder(PROPOSITION);
    let r = S.etatRevue(PROPOSITION, { ...d, 4: 'garder' });
    assert.equal(r.pret, false);
    assert.equal(r.libelle, 'Il reste 1 choix à faire');
    assert.equal(r.attente, '1 à trancher sur 2');
    r = S.etatRevue(PROPOSITION, { ...d, 4: 'garder', 5: 'ecarter' });
    assert.equal(r.pret, true);
    assert.equal(r.raison, null);
    assert.deepEqual(json(r.retenues), [0, 1, 2, 3, 4]);
    assert.equal(r.libelle, '5 lignes gardées sur 6');
    assert.equal(r.attente, 'Tout est tranché');
    assert.equal(S.etatRevue(PROPOSITION, { ...d, 4: 'peut-être', 5: 'garder' }).raison, 'à trancher', 'une décision inconnue ne tranche rien');
  });

  test('tout écarté : rien à accepter ; une ligne écartée avec une autre n\'attend plus de choix', () => {
    const tout = Object.fromEntries(PROPOSITION.lignes.map((l) => [l.indice, 'ecarter']));
    const r = S.etatRevue(PROPOSITION, tout);
    assert.equal(r.pret, false);
    assert.equal(r.raison, 'rien retenu');
    assert.equal(S.etatRevue(PROPOSITION, { ...tout, 2: 'garder' }).libelle, '1 ligne gardée sur 6');
    const { 1: _, ...sans1 } = { ...tout, 2: 'garder' };
    assert.equal(S.etatRevue(PROPOSITION, sans1).raison, 'à trancher');
    assert.equal(S.etatRevue(PROPOSITION, sans1, [1]).pret, true);
    assert.deepEqual(json(S.etatRevue(PROPOSITION, { ...sans1, 1: 'garder' }, [1]).retenues), [2], 'gardée, mais écartée avec celle dont elle dépend');
  });

  test('sans ligne signalée : pas de compteur ; proposition décidée : jamais prête', () => {
    const p = { statut: 'en attente', lignes: [{ indice: 0, signalements: [] }, { indice: 1, signalements: [] }] };
    assert.equal(S.etatRevue(p, S.toutGarder(p)).pret, true);
    assert.equal(S.etatRevue(p).attente, '');
    const r = S.etatRevue({ ...PROPOSITION, statut: 'acceptée' }, { ...S.toutGarder(PROPOSITION), 4: 'garder', 5: 'garder' });
    assert.equal(r.pret, false);
    assert.equal(r.raison, 'décidée');
  });

  test('étiquettes : le changement sensible par son nom, sans répéter ce qu\'il dit déjà', () => {
    const textes = (l) => json(S.etiquettesLigne(l)).map((e) => e.texte);
    assert.deepEqual(textes({ signalements: ['sensible', 'hors périmètre'], sensibles: [{ nature: 'portee', sens: 'plus', etiquette: 'Portée élargie' }] }), ['Portée élargie', 'Hors de la demande']);
    assert.deepEqual(textes({ signalements: ['sensible', 'attente modifiée'], sensibles: [{ nature: 'attente', sens: 'change', etiquette: 'Attente modifiée' }] }), ['Attente modifiée']);
  });
});

describe('brouillon : confirmation d\'un retour en arrière', () => {
  const etapes = [
    { numero: 1, statut: 'active', proposition: 'p1' },
    { numero: 2, statut: 'active', proposition: 'p2' },
    { numero: 3, statut: 'annulée', proposition: 'p3' },
    { numero: 4, statut: 'active', proposition: 'p4' },
  ];

  test('dit combien d\'étapes seront retirées, lesquelles, et ce que deviennent leurs propositions', () => {
    const c = S.confirmationRetour({ etapes, courante: 4, cible: 1 });
    assert.equal(c.retirees, 2, 'l\'étape déjà annulée ne compte pas');
    assert.deepEqual(json(c.numeros), [2, 4]);
    assert.equal(c.texte, 'Revenir à l\'étape 1 retire les 2 dernières étapes : étape 2 (proposition p2), étape 4 (proposition p4). Elles restent consultables dans l\'historique ; la proposition de l\'étape 2 repasse en attente, les suivantes aussi, sauf celles dont un fichier qu\'elles écrivent a changé depuis : elles deviennent périmées.');
  });

  test('une étape : au singulier ; retour à l\'étape courante : rien de retiré', () => {
    const une = S.confirmationRetour({ etapes, courante: 4, cible: 2 });
    assert.equal(une.retirees, 1);
    assert.equal(une.texte, 'Revenir à l\'étape 2 retire la dernière étape : étape 4 (proposition p4). Elle reste consultable dans l\'historique, et sa proposition repasse en attente.');
    assert.equal(S.confirmationRetour({ etapes, courante: 4, cible: 4 }).texte, 'Revenir à l\'étape 4 ne retire aucune étape.');
    assert.equal(S.confirmationRetour({ etapes, courante: 2, cible: 0 }).retirees, 2);
  });
});

describe('assistant : mode de la zone de saisie (Discuter / Proposer)', () => {
  const modes = [
    { mode: 'discuter', libelle: 'Discuter', aide: 'Discuter : questions et explications, aucune modification' },
    { mode: 'proposer', libelle: 'Proposer', aide: 'Proposer : l\'assistant prépare des changements que vous relirez' },
  ];
  test('sans conversation ni choix : Proposer, avec ce que fait le mode et une indication qui demande un cas concret', () => {
    const { explication, vide, ...reste } = json(S.saisieAssistant({ modes }));
    assert.deepEqual(reste, { mode: 'proposer', items: 'Discuter|*Proposer', aide: modes[1].aide, indication: 'Décrivez l\'évolution souhaitée, avec un exemple concret si possible…' });
    assert.equal(explication, 'Les propositions se préparent sur le projet ; vous choisirez de les accepter dans un brouillon ou dans le projet.');
    assert.match(vide, /prépare une ou plusieurs propositions/);
    assert.equal(S.saisieAssistant({ modes, brouillon: { id: 'b1', nom: 'Essai' } }).explication, 'Les propositions se préparent sur le brouillon b1 (« Essai »).');
  });
  test('Discuter : l\'aide et l\'état vide n\'annoncent aucune proposition', () => {
    const d = S.saisieAssistant({ modes, choisi: 'discuter' });
    assert.equal(d.explication, 'L\'assistant lit le projet et répond ; il ne prépare aucune proposition et ne modifie rien.');
    assert.equal(S.saisieAssistant({ modes, choisi: 'discuter', brouillon: { id: 'b2', nom: 'x' } }).explication, 'L\'assistant lit le brouillon b2 et répond ; il ne prépare aucune proposition et ne modifie rien.');
    assert.doesNotMatch(d.vide, /prépare une|vous les soumet/);
    assert.match(d.vide, /il ne prépare aucune proposition/);
  });
  test('le mode de la conversation affichée est repris (mémorisé par conversation), un choix de l\'analyste l\'emporte', () => {
    const c = { id: 'c1', mode: 'discuter' };
    assert.deepEqual((({ explication, vide, ...r }) => r)(json(S.saisieAssistant({ modes, conversation: c }))), { mode: 'discuter', items: '*Discuter|Proposer', aide: modes[0].aide, indication: 'Posez une question sur le modèle…' });
    assert.equal(S.saisieAssistant({ modes, conversation: c, choisi: 'proposer' }).mode, 'proposer', 'passer de Discuter à Proposer est permis');
    assert.equal(S.saisieAssistant({ modes, conversation: { id: 'c0' } }).mode, 'proposer', 'une fiche d\'avant les modes était en Proposer');
    assert.equal(S.saisieAssistant({ modes, choisi: 'inconnu' }).mode, 'proposer');
  });
  test('sans les modes du serveur (moteur pas encore lu) : libellés seuls', () => {
    assert.deepEqual((({ explication, vide, ...r }) => r)(json(S.saisieAssistant({ choisi: 'discuter' }))), { mode: 'discuter', items: '*Discuter|Proposer', aide: 'Discuter', indication: 'Posez une question sur le modèle…' });
  });
});

describe('besoin : ligne de traçabilité d\'une exigence', () => {
  const sc = (label, ok = null, autres = {}) => ({ id: `conges:${label}`, label, ok, holdout: false, existe: true, ...autres });
  const el = (libelle) => ({ reference: `conges:${libelle}`, libelle });
  test('nombres seuls dans la ligne, comme la maquette ; non jouée : aucun résultat inventé', () => {
    const l = S.ligneTracabilite({ id: 'E3', scenarios: [sc('a'), sc('b')], elements: [el('Entité « A », attribut « b »'), el('E « B »'), el('E « C »'), el('E « D »')] });
    assert.equal(l.texte, 'Réalisée par 4 éléments · vérifiée par 2 scénarios, 2 non joués');
    assert.doesNotMatch(l.texte, /«|vert|rouge/, 'aucun nom ni résultat dans la ligne');
    assert.equal(l.voir, 'Détail');
    assert.equal(l.masquer, 'Masquer le détail');
    assert.equal(l.nomBouton, 'Détail de E3 : 4 éléments et 2 scénarios', 'nom distinctif du bouton');
    // Détail : un nom par entrée (une virgule dans un libellé ne coupe rien), scénarios « non joué ».
    assert.deepEqual(json(l.groupes[0].items.map((x) => x.texte)), ['Entité « A », attribut « b »', 'E « B »', 'E « C »', 'E « D »']);
    assert.deepEqual(json(l.groupes[1].items.map((x) => x.etat)), ['non joué', 'non joué']);
    const un = S.ligneTracabilite({ id: 'E1', scenarios: [sc('a')], elements: [el('x')] });
    assert.equal(un.texte, 'Réalisée par 1 élément · vérifiée par 1 scénario, 1 non joué');
    assert.equal(un.nomBouton, 'Détail de E1 : 1 élément et 1 scénario');
  });
  test('jouée : les résultats comptés dans la ligne, les noms avec leur résultat dans le détail', () => {
    const l = S.ligneTracabilite({ id: 'E2', scenarios: [sc('a, b', true), sc('c', false), sc('d', true, { holdout: true }), sc('e')], elements: [el('x'), el('y')] }, { joue: true });
    assert.equal(l.texte, 'Réalisée par 2 éléments · vérifiée par 4 scénarios, 2 verts, 1 rouge, 1 non joué');
    assert.deepEqual(json(l.groupes[1].items), [
      { texte: 'a, b', etat: 'vert', holdout: false }, { texte: 'c', etat: 'rouge', holdout: false },
      { texte: 'd', etat: 'vert', holdout: true }, { texte: 'e', etat: 'non joué', holdout: false },
    ]);
    assert.equal(S.ligneTracabilite({ scenarios: [sc('a', true), sc('b', true), sc('c', true)], elements: [el('x')] }, { joue: true }).texte, 'Réalisée par 1 élément · vérifiée par 3 scénarios, 3 verts');
  });
  test('rien ne la couvre : dit en alerte, pas de détail ; scénario introuvable', () => {
    const vide = S.ligneTracabilite({ id: 'E9', scenarios: [], elements: [] }, { joue: true });
    assert.equal(vide.texte, 'Aucun élément du modèle ne la réalise · aucun scénario ne la vérifie');
    assert.deepEqual(json(vide.groupes.map((g) => g.alerte)), [true, true]);
    assert.equal(vide.detail, false);
    const perdu = S.ligneTracabilite({ scenarios: [sc('z', null, { existe: false })], elements: [] }, { joue: true });
    assert.equal(perdu.texte, 'Aucun élément du modèle ne la réalise · vérifiée par 1 scénario, 1 introuvable');
  });
  test('liste des exigences : sept montrées, « Voir les N autres » en pied (nom accessible : « … exigences »)', () => {
    assert.deepEqual(json(S.listeExigences(15)), { visibles: 7, autres: 8, voir: 'Voir les 8 autres', masquer: 'Masquer', nomVoir: 'Voir les 8 autres exigences' });
    assert.deepEqual(json(S.listeExigences(8)), { visibles: 7, autres: 1, voir: 'Voir l\'autre', masquer: 'Masquer', nomVoir: 'Voir l\'autre exigence' });
    assert.deepEqual(json(S.listeExigences(3)), { visibles: 3, autres: 0, voir: '', masquer: '', nomVoir: '' });
  });
});

describe('thème « atelier » : jetons du système de design et contrastes (WCAG AA, 4,5:1 pour le texte)', () => {
  const css = readFileSync(join(racine, 'src/studio/studio.css'), 'utf8');
  const systeme = JSON.parse(readFileSync(join(racine, 'docs/design/systeme-atelier/tokens.json'), 'utf8'));
  const blocClair = css.match(/\[data-wf-theme~="atelier"\]\s*\{([^}]*)\}/)[1];
  const blocSombre = css.match(/@media \(prefers-color-scheme: dark\)\s*\{\s*\[data-wf-theme~="atelier"\]\s*\{([^}]*)\}/)?.[1] ?? '';
  const lire = (bloc) => Object.fromEntries([...bloc.matchAll(/--atelier-([\w-]+):\s*([^;]+);/g)].map(([, n, v]) => [n, v.trim()]));
  const themes = { clair: lire(blocClair), sombre: { ...lire(blocClair), ...lire(blocSombre) } };

  test('chaque jeton de tokens.json est une variable --atelier-<jeton>, à la même valeur, en clair et en sombre', () => {
    const ecarts = [];
    for (const { name, value } of systeme.color.tokens) {
      if (themes.clair[name]?.toLowerCase() !== value.light) ecarts.push(`${name} clair : ${themes.clair[name]} au lieu de ${value.light}`);
      if (themes.sombre[name]?.toLowerCase() !== value.dark) ecarts.push(`${name} sombre : ${themes.sombre[name]} au lieu de ${value.dark}`);
    }
    for (const groupe of ['spacing', 'radius', 'size']) {
      for (const { name, value } of systeme[groupe].tokens) if (themes.clair[name] !== value) ecarts.push(`${name} : ${themes.clair[name]} au lieu de ${value}`);
    }
    for (const { name, value } of systeme.shadow.tokens) {
      const [clair, sombre] = typeof value === 'string' ? [value, value] : [value.light, value.dark];
      if (themes.clair[name] !== clair) ecarts.push(`${name} clair`);
      if (themes.sombre[name] !== sombre) ecarts.push(`${name} sombre`);
    }
    for (const st of systeme.type.groups[0].styles) {
      const attendu = `${st.fontWeight} ${st.fontSize}/${st.lineHeight} var(--atelier-sans)`;
      if (themes.clair[st.name] !== attendu) ecarts.push(`${st.name} : ${themes.clair[st.name]}`);
      if (st.letterSpacing && themes.clair[`${st.name}-tracking`] !== st.letterSpacing) ecarts.push(`${st.name}-tracking`);
    }
    assert.equal(themes.clair.sans, systeme.type.families.sans);
    assert.deepEqual(ecarts, []);
  });

  test('les règles du studio n\'emploient que des jetons : aucune couleur écrite en dur, aucune variable --studio-* de couleur', () => {
    const regles = css.slice(css.indexOf('/* ---- Base'));
    assert.deepEqual(regles.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi) ?? [], [], 'couleurs hors jetons');
    const inconnues = [...new Set([...regles.matchAll(/var\(--atelier-([\w-]+)\)/g)].map((m) => m[1]))].filter((n) => !(n in themes.clair));
    assert.deepEqual(inconnues, [], 'variables --atelier-* sans jeton');
    assert.deepEqual([...new Set([...regles.matchAll(/var\(--(wf-[\w-]+)\)/g)].map((m) => m[1]))], [], 'les règles passent par les jetons, pas par --wf-*');
  });

  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

  // Texte → fond, tels que les règles du studio les associent.
  const PAIRES = [
    ['ink', 'bg'], ['ink', 'surface-sidebar'], ['ink', 'surface-detail'], ['ink', 'surface-muted'], ['ink', 'surface-control'], ['ink', 'surface-active'],
    ['ink-secondary', 'bg'], ['ink-secondary', 'surface-sidebar'], ['ink-secondary', 'surface-detail'], ['ink-secondary', 'surface-muted'],
    ['ink-tertiary', 'surface-sidebar'], ['ink-tertiary', 'surface-control'], ['ink-tertiary', 'surface-active'], ['ink-tertiary', 'surface-muted'],
    ['on-accent', 'accent'], ['on-primary', 'primary'], ['accent-ink', 'bg'], ['accent-ink', 'surface-detail'], ['accent-ink', 'accent-soft'], ['link', 'bg'],
    ['added', 'bg'], ['added', 'added-soft'], ['changed', 'bg'], ['changed', 'surface-muted'], ['changed', 'changed-soft'], ['changed-ink', 'changed-soft'],
    ['assumption', 'bg'], ['assumption', 'surface-muted'], ['removed', 'bg'], ['removed', 'surface-detail'],
    // Ligne choisie d'une liste (DA-28) : un état vert, orange ou rouge s'y lit.
    ['added', 'surface-control'], ['changed', 'surface-control'], ['removed', 'surface-control'],
  ];
  // Contour d'un champ de saisie (chantier 13, décision 3 ; WCAG 1.4.11) : 3:1 au moins sur le fond et chaque surface où
  // un formulaire de fiche se pose, dans les deux thèmes ; le contour des boutons (control-border) n'y suffit pas.
  for (const [nom, jetons] of Object.entries(themes)) {
    test(`${nom} : contour des champs (field-border) à 3:1 au moins sur bg et les surfaces`, () => {
      for (const fond of ['bg', 'surface-detail', 'surface-muted', 'surface-sidebar', 'surface-control']) {
        const c = contraste(jetons['field-border'], jetons[fond]);
        assert.ok(c >= 3, `field-border ${jetons['field-border']} sur ${fond} ${jetons[fond]} : ${c.toFixed(2)}:1`);
      }
      assert.ok(contraste(jetons['control-border'], jetons.bg) < 3, 'control-border reste sous 3:1 : il ne sert pas aux champs');
    });
  }
  test('les champs du studio prennent le contour field-border, pas control-border', () => {
    assert.match(css, /\.studio-app \.wf-control \{ border-color: var\(--atelier-field-border\);/);
  });
  // Associations interdites (sous 4,5:1 dans au moins un thème) : la feuille du studio ne les emploie pas.
  const INTERDITES = [['ink-secondary', 'surface-active'], ['ink-secondary', 'surface-control'], ['added', 'surface-active'], ['removed', 'surface-active']];
  test('associations interdites : sous 4,5:1, et la ligne choisie (surface-control) passe son texte secondaire en ink-tertiary', () => {
    for (const [texte, fond] of INTERDITES) assert.ok(Object.values(themes).some((j) => contraste(j[texte], j[fond]) < 4.5), `${texte} sur ${fond} n'est plus interdite`);
    const css = readFileSync(join(racine, 'src/studio/studio.css'), 'utf8');
    assert.match(css, /\.studio-lien-ligne\.est-actif \.studio-petit \{ color: var\(--atelier-ink-tertiary\); \}/);
    for (const ligne of ['studio-lien-ligne', 'studio-ligne-objet']) assert.match(css, new RegExp(`\\.${ligne}\\.est-actif \\{ background: var\\(--atelier-surface-control\\); \\}`));
  });
  for (const [nom, jetons] of Object.entries(themes)) {
    for (const [texte, fond] of PAIRES) {
      test(`${nom} : ${texte} sur ${fond}`, () => {
        assert.ok(jetons[texte] && jetons[fond], `jetons ${texte} et ${fond} déclarés`);
        const c = contraste(jetons[texte], jetons[fond]);
        assert.ok(c >= 4.5, `${jetons[texte]} sur ${jetons[fond]} : ${c.toFixed(2)}:1`);
      });
    }
  }
});

describe('API servie à la page', () => {
  let temporaire;
  before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-interface-')); });
  after(() => { rmSync(temporaire, { recursive: true, force: true }); });

  async function ouvrir(nom, exemple = 'gestion-salles') {
    const dossier = join(temporaire, nom);
    cpSync(join(racine, 'examples', exemple), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
    const appeler = async (methode, chemin, corps) => {
      const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': studio.jeton, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
      return { status: r.status, corps: await r.json().catch(() => null) };
    };
    return { dossier, studio, appeler };
  }

  test('page : thème atelier choisi d\'office, client en modules ES servis par une liste fermée', async () => {
    const { studio } = await ouvrir('page');
    try {
      const html = await (await fetch(studio.base)).text();
      assert.match(html, /<html lang="fr" data-wf-theme="atelier" data-wf-themes="atelier"( data-nouveau-studio)?>/);
      assert.match(html, /<body class="studio-app">/);
      // Sans copie locale, wf vient du CDN à la version du registre (0.11 ou plus : menu repliable, wf-segmented).
      const version = JSON.parse(readFileSync(join(racine, 'src/wf-registre.json'), 'utf8')).version;
      assert.ok(html.includes(`https://cdn.jsdelivr.net/gh/ismomh/wf@${version}/lib/wf.js`), 'wf.js du CDN à la version du registre');
      assert.ok(html.includes(`https://cdn.jsdelivr.net/gh/ismomh/wf@${version}/lib/wf.css`));
      // Intégrité des sous-ressources : empreintes du registre, crossorigin anonyme.
      const { integrite } = JSON.parse(readFileSync(join(racine, 'src/wf-registre.json'), 'utf8'));
      assert.match(integrite['wf.js'], /^sha384-[A-Za-z0-9+/]{64}$/);
      assert.match(integrite['wf.css'], /^sha384-[A-Za-z0-9+/]{64}$/);
      assert.ok(html.includes(`<script src="https://cdn.jsdelivr.net/gh/ismomh/wf@${version}/lib/wf.js" integrity="${integrite['wf.js']}" crossorigin="anonymous" defer>`), 'wf.js avec son empreinte');
      assert.ok(html.includes(`<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/ismomh/wf@${version}/lib/wf.css" integrity="${integrite['wf.css']}" crossorigin="anonymous">`), 'wf.css avec son empreinte');
      // Politique de contenu : scripts du studio et du seul dossier de wf sur le CDN, requêtes vers le studio.
      const politique = (await fetch(studio.base)).headers.get('content-security-policy');
      assert.match(politique, new RegExp(`script-src 'self' https://cdn\\.jsdelivr\\.net/gh/ismomh/wf@${version.replace(/\./g, '\\.')}/lib/;`));
      assert.match(politique, /default-src 'self'/);
      assert.match(politique, /connect-src 'self'/);
      assert.match(politique, /object-src 'none'/);
      assert.doesNotMatch(politique.match(/script-src [^;]*/)[0], /unsafe/);
      // Client découpé (décision 7) : un module ES d'entrée, après wf.js ; chaque module préchargé.
      assert.ok(html.includes('<script type="module" src="/client/studio.js"></script>'));
      assert.ok(html.indexOf('/lib/wf.js') < html.indexOf('/client/studio.js'), 'wf.js avant le client');
      for (const m of MODULES_CLIENT) assert.ok(html.includes(`<link rel="modulepreload" href="/client/${m}.js">`), m);
      for (const f of [...FICHIERS_RACINE.filter((x) => x.endsWith('.js')).map((x) => `/${x}`), ...MODULES_CLIENT.map((m) => `/client/${m}.js`)]) {
        const script = await fetch(`${studio.base}${f}`);
        assert.equal(script.status, 200, f);
        assert.match(script.headers.get('content-type'), /javascript/, f);
      }
      assert.match(await (await fetch(`${studio.base}/interface.js`)).text(), /^export \{/m);
      // Liste fermée : ni l'ancien script, ni un module absent de la liste, ni un fichier du serveur.
      for (const f of ['/studio.js', '/client/inconnu.js', '/client/../serveur.js', '/serveur.js', '/client/studio.css']) assert.equal((await fetch(`${studio.base}${f}`)).status, 404, f);
      // Chaque fichier du dossier client est dans la liste (sans quoi la page le demanderait en vain).
      assert.deepEqual(readdirSync(join(racine, 'src/studio/client')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort(), [...MODULES_CLIENT].sort());
    } finally {
      await studio.fermer();
    }
  });

  test('copie locale de wf : ni empreinte ni CDN dans la page, politique limitée au studio', async () => {
    const wf = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
    if (!existsSync(join(wf, 'lib', 'wf.js'))) {
      // Joué par le job « Studio dans un navigateur » : là, une copie de wf absente est une faute, pas un abandon.
      assert.notEqual(process.env.DEFAR_NAVIGATEUR, 'obligatoire', `wf introuvable dans ${wf} (DEFAR_WF) alors que DEFAR_NAVIGATEUR=obligatoire`);
      return;
    }
    const dossier = join(temporaire, 'page-locale');
    cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf });
    try {
      const r = await fetch(studio.base);
      const html = await r.text();
      assert.ok(html.includes('<script src="/wf/wf.js" defer>'));
      assert.doesNotMatch(html, /integrity=|jsdelivr/);
      assert.match(r.headers.get('content-security-policy'), /script-src 'self';/);
    } finally { await studio.fermer(); }
  });

  test('empreintes du registre : celles de lib/wf.js et lib/wf.css à l\'étiquette de la version, dans le clone de wf', (t) => {
    const wf = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
    const { version, integrite } = JSON.parse(readFileSync(join(racine, 'src/wf-registre.json'), 'utf8'));
    const lire = (f) => { try { return execFileSync('git', ['-C', wf, 'show', `v${version}:lib/${f}`], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }); } catch { return null; } };
    const js = lire('wf.js');
    if (!js) { t.skip(`clone de wf (${wf}) sans l'étiquette v${version}`); return; }
    assert.equal(integrite['wf.js'], `sha384-${createHash('sha384').update(js).digest('base64')}`);
    assert.equal(integrite['wf.css'], `sha384-${createHash('sha384').update(lire('wf.css')).digest('base64')}`);
  });

  test('résumé du projet : compteurs du besoin, étapes du brouillon, cycles de vie', async () => {
    const { studio, appeler } = await ouvrir('resume-conges', 'conges');
    try {
      const { corps } = await appeler('GET', '/api/projet');
      assert.deepEqual(corps.besoin, { exigences: 19, hypotheses: 23, aConfirmer: 22 });
      assert.equal(corps.brouillon, null);
      const cycles = elementsDeLIndex((await appeler('GET', '/api/modele/index')).corps).filter((e) => e.sorte === 'cycle');
      assert.ok(cycles.length >= 1);
      assert.ok(cycles.every((c) => c.fonctionnalite && c.label && c.etats > 0));
      const ouvert = await appeler('POST', '/api/brouillon/ouvrir', {});
      assert.equal(ouvert.status, 200);
      assert.equal((await appeler('GET', '/api/projet')).corps.brouillon.etapes, 0);
    } finally {
      await studio.fermer();
    }
    const sans = await ouvrir('resume-salles');
    try {
      assert.equal((await sans.appeler('GET', '/api/projet')).corps.besoin, null, 'sans requirements.json, pas de compteur');
    } finally {
      await sans.studio.fermer();
    }
  });

  test('vues et aperçu des lignes retenues (?indices=) ; liste vide, liste invalide, proposition décidée', async () => {
    const { dossier, studio, appeler } = await ouvrir('apercu');
    try {
      const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
      const { id } = await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
      const liste = (await appeler('GET', '/api/propositions')).corps;
      assert.equal(liste.find((p) => p.id === id).aTrancher, 2, 'nombre de lignes à trancher dans la liste');

      // Vues : toutes les lignes (sans indices), ou seulement les retenues.
      const toutes = (await appeler('GET', `/api/propositions/${id}/vues`)).corps;
      const perimetre = (await appeler('GET', `/api/propositions/${id}/vues?indices=0,1,2,3`)).corps;
      const aide = (v) => JSON.stringify(v).includes('Obligatoire si le motif est « autre »');
      assert.equal(aide(toutes), true);
      assert.equal(aide(perimetre), false, 'l\'hypothèse non retenue n\'est pas dans les vues');
      assert.ok(perimetre.ecrans.some((e) => e.ecran === 'reservation-validation'));
      const rien = (await appeler('GET', `/api/propositions/${id}/vues?indices=`)).corps;
      assert.deepEqual([rien.entites.length, rien.ecrans.length], [0, 0]);
      assert.equal((await appeler('GET', `/api/propositions/${id}/vues?indices=0,x`)).status, 400);
      assert.equal((await appeler('GET', `/api/propositions/${id}/apercu?indices=-1`)).status, 400);

      // Aperçu : écrans modifiés rendus pour un persona, écrans touchés indirectement groupés par cause (rendus aussi,
      // insérés par la page à la demande), sans lien ni annotation.
      const a = (await appeler('GET', `/api/propositions/${id}/apercu?indices=0,1,2,3`)).corps;
      const rendus = (x) => [...x.ecrans, ...x.indirects.flatMap((g) => g.ecrans).filter((e) => e.html !== undefined)];
      assert.ok(a.personas.length >= 3);
      assert.ok(a.personas.every((p) => p.id && p.label && Array.isArray(p.roles) && Number.isInteger(p.visibles)));
      assert.equal(a.ecrans[0].ref, 'reservations:reservation-validation');
      assert.equal(a.ecrans[0].direct, true);
      assert.equal(a.ecrans[0].nature, 'modification');
      assert.ok(a.ecrans.every((e) => e.direct), 'les écrans montrés en entier sont les écrans modifiés');
      const indirect = a.indirects.flatMap((g) => g.ecrans).find((e) => e.ref === 'reservations:reservation-detail');
      assert.ok(indirect && !indirect.direct && indirect.nature === 'indirect', 'écran d\'une entité modifiée, touché indirectement');
      assert.ok(indirect.causes.length >= 1, 'ses causes en clair');
      assert.ok(a.indirects.every((g) => /^\d+ écrans? /.test(g.texte) && g.ecrans.length), 'groupes par cause, avec leur nombre');
      assert.ok(a.personas.find((p) => p.id === a.persona).visibles > 0, 'persona choisi : il voit un écran touché');
      assert.ok(a.horloge);
      for (const e of rendus(a)) {
        assert.doesNotMatch(e.html, /href=/, `aucun lien (${e.ref})`);
        assert.doesNotMatch(e.html, /<wf-(marker|note|specs)\b/, `aucune annotation de maquette (${e.ref})`);
        assert.doesNotMatch(e.html, /<script|javascript:/i);
        // Relecture : un écran rendu ne pose pas de titre de niveau 1 dans la page du studio (un seul h1 : la proposition).
        assert.doesNotMatch(e.html, /<wf-heading(?![^>]*level="3")/, `titres de l'écran au niveau 3 (${e.ref})`);
      }
      assert.match(rendus(a).find((e) => e.ref === 'reservations:reservation-detail').html, /Atelier budget/, 'données du jeu d\'essai');
      // Relecture : le jeu d'essai ne met rien dans la file « Réservations à valider » du gestionnaire ; la fiche
      // (où le champ est ajouté) n'y paraît donc pas. L'aperçu le dit au lieu de laisser croire que rien ne change.
      const validation = a.ecrans.find((e) => e.ref === 'reservations:reservation-validation');
      assert.equal(validation.sansEnregistrement, true, 'maître-détail sans ligne à montrer');
      assert.equal(rendus(a).find((e) => e.ref === 'reservations:reservation-detail').sansEnregistrement, false);
      // L'hypothèse gardée apparaît dans l'aperçu (aide du commentaire).
      const garde = (await appeler('GET', `/api/propositions/${id}/apercu?indices=0,1,2,3,4`)).corps;
      assert.equal(rendus(garde).some((e) => e.html.includes('Obligatoire si le motif est « autre »')), true);
      assert.equal(rendus(a).some((e) => e.html.includes('Obligatoire si le motif est « autre »')), false);
      // Persona demandé : un persona qui ne voit pas l'écran de validation ne l'a pas, et le sait.
      const autre = a.personas.find((p) => p.id !== a.persona);
      const vu = (await appeler('GET', `/api/propositions/${id}/apercu?indices=0,1,2,3&persona=${encodeURIComponent(autre.id)}`)).corps;
      assert.equal(vu.persona, autre.id);
      assert.equal(vu.caches.length, vu.touches - autre.visibles, 'les écrans touchés qu\'il ne voit pas sont nommés');
      // Chaque écran qu'il voit est rendu ou nommé (sans page à lui montrer).
      assert.equal(vu.vus, autre.visibles);
      assert.equal(rendus(vu).length + vu.nonMontres.length + vu.indirects.flatMap((g) => g.ecrans).filter((e) => e.html === undefined).length, autre.visibles);
      // Rien de retenu : aucun écran touché.
      const vide = (await appeler('GET', `/api/propositions/${id}/apercu?indices=`)).corps;
      assert.equal(vide.touches, 0);
      assert.deepEqual(vide.ecrans, []);

      // L'acceptation garde son contrat : la liste des lignes retenues.
      const acceptee = await appeler('POST', `/api/propositions/${id}/accepter`, { indices: [0, 1, 2, 3, 4] });
      assert.equal(acceptee.status, 200);
      assert.equal(acceptee.corps.acceptees, 5);
      const decidee = (await appeler('GET', `/api/propositions/${id}/apercu?indices=0`)).corps;
      assert.ok(decidee.indisponible, 'une proposition décidée n\'a plus d\'aperçu');
      // Ses vues restent celles figées à la décision, quels que soient les indices demandés.
      assert.equal(aide((await appeler('GET', `/api/propositions/${id}/vues?indices=`)).corps), true);
    } finally {
      await studio.fermer();
    }
  });
});
