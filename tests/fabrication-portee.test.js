// Fabrication et rôles réservés à une structure (docs/conception-cloisonnement.md, décision 12, sections 10 et
// 12, étape 3) : famille de contrôles dérivés « portee », dont les attendus se calculent sur le jeu d'essai
// (src/fabrication/controles/rattachements.js), vérifiée par mutation du moteur qui joue l'application
// d'épreuve du cloisonnement (examples/epreuve-cloisonnement) : chaque usage de for a son mutant.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, rapportControles, FAMILLES } from '../src/fabrication/controles.js';
import { organigrammeDuJeu, rolesEffectifs, roleVaut, structuresDuRole } from '../src/fabrication/controles/rattachements.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const FAMILLE = 'portee';

const projet = await chargerProjet(join(racine, 'examples/epreuve-cloisonnement'), { catalogue: CATALOGUE });
const { modele, essai } = resoudreProjet(projet);
const { implementations } = await chargerImplementations(projet, modele);

/**
 * Joue la famille sur le moteur de référence altéré : `modeleDuMoteur` remplace le modèle qu'il exécute (les
 * contrôles restent ceux du vrai modèle), `essaiDuMoteur` son jeu d'essai ; `alterer(moteur)` est appelé après
 * chaque réinitialisation.
 */
async function controler({ alterer = () => {}, modeleDuMoteur = modele, essaiDuMoteur = essai, familles = [FAMILLE], modeleControle = modele, essaiControle = essai } = {}) {
  const moteur = creerMoteur(modeleDuMoteur, { implementations, essai: essaiDuMoteur });
  const reinitialiser = moteur.reinitialiser;
  moteur.reinitialiser = function (...args) { const r = reinitialiser.apply(this, args); alterer(this); return r; };
  moteur.reinitialiser();
  return jouerControles({ modele: modeleControle, essai: essaiControle, transport: transportLocal(creerApi(moteur)), familles });
}
const DESIGNATIONS_9C = [
  'acces:DemandeMateriel : après soumettre par lea, l\'étape « Gestionnaire des moyens du site du demandeur » attend les porteurs de acces:gestionnaire-materiel dont la portée couvre la ligne (["N105"])',
  'acces:DemandeMateriel : P5D après soumettre par lea, l\'étape « Gestionnaire des moyens du site du demandeur » s\'escalade aux porteurs de acces:responsable-materiel dont la portée couvre la ligne (["N103","N104","N105"])',
  'acces:DemandeMateriel : après refuser par yann, la notification acces:materiel-refuse va aux porteurs de acces:responsable-materiel dont la portée couvre la ligne (["N103","N104"])',
];
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);
const avecFor = (modifier) => {
  const m = structuredClone(modele);
  modifier(m.moduleRoles);
  return m;
};

describe('rattachements du jeu d\'essai (attendus de la famille « portee »)', () => {
  const organigramme = organigrammeDuJeu(modele, essai);

  test('l\'organigramme se lit dans les données du jeu d\'essai : rh-socle (DG, ETU, LOG) et les sites fictifs', () => {
    assert.deepEqual([...organigramme.parCle].sort(), ['ANT-LOG-N', 'ANT-SEC-N', 'ANT-SEC-S', 'DG', 'ETU', 'LOG', 'SITE-EST', 'SITE-NORD', 'SITE-SUD']);
    assert.equal(organigramme.rattachement('N101'), 'ANT-LOG-N');
    assert.equal(organigramme.rattachement('D001'), 'DG');
    assert.equal(organigramme.rattachement('X999'), null);
    assert.deepEqual([...structuresDuRole(organigramme, { structure: 'SITE-NORD', includeDescendants: true })].sort(), ['ANT-LOG-N', 'ANT-SEC-N', 'SITE-NORD']);
    assert.deepEqual([...structuresDuRole(organigramme, { structure: 'SITE-NORD', includeDescendants: false })], ['SITE-NORD']);
    assert.deepEqual([...structuresDuRole(organigramme, { structure: 'INCONNUE', includeDescendants: true })], []);
  });

  test('rôles qui valent : includeDescendants, site même, autre site, rôle sans for', () => {
    const effectifs = (login, roles) => rolesEffectifs(modele, organigramme, roles, login);
    assert.deepEqual(effectifs('N104', ['acces:responsable-nord', 'acces:demandeur-nord']), ['acces:demandeur-nord']);
    assert.deepEqual(effectifs('N103', ['acces:responsable-nord', 'acces:demandeur-nord']), ['acces:responsable-nord', 'acces:demandeur-nord']);
    assert.deepEqual(effectifs('S202', ['acces:chef-securite-nord']), []);
    assert.equal(roleVaut(modele, organigramme, 'acces:superviseur', 'X999'), true);
    assert.equal(roleVaut(modele, null, 'acces:demandeur-nord', 'N101'), false);
  });

  test('une relation par { ref } se suit comme une clé', () => {
    const e = structuredClone(essai);
    const paul = e.data.filter((b) => b.entity === 'rh-socle:Agent').flatMap((b) => b.rows).find((r) => r.matricule === 'S201');
    paul.structure = { ref: 'site-nord' };
    assert.equal(organigrammeDuJeu(modele, e).rattachement('S201'), 'SITE-NORD');
  });

  test('sans organisation dans le modèle, pas d\'organigramme : tout rôle réservé est sans effet attendu', () => {
    assert.equal(organigrammeDuJeu({ ...modele, organization: undefined }, essai), null);
  });
});

describe('famille « portee »', () => {
  test('elle est inscrite au registre, juste après « cloisonnement »', () => {
    const noms = Object.keys(FAMILLES);
    assert.equal(noms.indexOf(FAMILLE), noms.indexOf('cloisonnement') + 1);
  });

  test('le modèle intact passe tous ses contrôles, sur chaque usage de for', async () => {
    const bilan = await controler();
    assert.ok(bilan.ok, rapportControles(bilan));
    const descriptions = bilan.controles.map((c) => c.description);
    for (const motif of [/rôles de module de la session/, /ouvre les fonctionnalités/, /ne garde que les composants réservés/, /condition acces:vueDuChefSecurite \(hasRole\)/,
      /API déclarée acces:demandes-soumises/, /paramètre acces:delaiPrevenance/, /transition clore lui est refusée/, /attend les porteurs de acces:chef-securite-nord/,
      /propre rattachement/, /dès la requête suivante/, /cycle/, /s'escalade aux porteurs de acces:responsable-nord/, /notification acces:acces-refuse/,
      /muté par nora .* ne décide plus/, /identifiant de connexion de sa propre fiche/, /prendre son rattachement/, /que désigne un rôle réservé/, /son propre rattachement en dépend/]) {
      assert.ok(descriptions.some((d) => motif.test(d)), `aucun contrôle ne répond à ${motif}`);
    }
    assert.ok(bilan.total >= 45, `${bilan.total} contrôles seulement`);
  });

  test('toutes les familles passent sur l\'épreuve (les rôles qui valent remplacent les rôles inclus)', async () => {
    const bilan = await controler({ familles: null });
    assert.ok(bilan.ok, rapportControles(bilan));
  });

  test('un modèle sans rôle réservé ne joue rien', async () => {
    const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
    const r = resoudreProjet(salles);
    const { implementations: impl } = await chargerImplementations(salles, r.modele);
    const moteur = creerMoteur(r.modele, { implementations: impl, essai: r.essai });
    moteur.reinitialiser();
    const bilan = await jouerControles({ modele: r.modele, essai: r.essai, transport: transportLocal(creerApi(moteur)), familles: [FAMILLE] });
    assert.equal(bilan.total, 0);
  });

  test('mutant : for appliqué dans rolesSur seul (la session garde tous ses rôles)', async () => {
    const bilan = await controler({
      alterer: (moteur) => {
        const vraie = moteur.session.bind(moteur);
        const rolesSur = moteur.rolesSur.bind(moteur);
        moteur.session = (id) => { const s = vraie(id); return { ...moteur.annuaire.get(s.login) }; };
        moteur.rolesSur = (s, ref) => (s.systeme ? rolesSur(s, ref) : rolesSur({ ...s, roles: vraie(s.login).roles }, ref));
      },
    });
    const e = echecs(bilan);
    for (const attendu of [
      'marc : les rôles de module de la session sont ceux qui valent pour lui (["acces:demandeur-nord","acces:responsable-materiel"])',
      'sophie : /api/meta/app ouvre les fonctionnalités de ses rôles qui valent ([])',
      'marc : l\'écran acces:demande-detail ne garde que les composants réservés à ses rôles qui valent',
      'sophie : les conditions d\'affichage de acces:demande-detail lui sont refusées (403, écran hors de ses fonctionnalités)',
      'marc : l\'API déclarée acces:demandes-soumises lui est refusée (403)',
      'marc : le paramètre acces:delaiPrevenance lui est en lecture seule (droit d\'écriture d\'un rôle qui vaut)',
    ]) assert.ok(e.includes(attendu), `${attendu} — échecs : ${e.join(' | ')}`);
  });

  test('mutant : membresDuRole sans for (tous les porteurs sont désignés)', async () => {
    const bilan = await controler({
      alterer: (moteur) => { moteur.membresDuRole = (role) => [...moteur.annuaire.values()].filter((u) => u.roles.includes(role)).map((u) => u.login).sort(); },
    });
    assert.deepEqual(echecs(bilan), [
      'acces:DemandeAcces : après soumettre par lea, l\'étape « Chef sécurité du site Nord » attend les porteurs de acces:chef-securite-nord pour qui il vaut (["N102"])',
      'acces:DemandeAcces : P3D après soumettre par lea, l\'étape « Chef sécurité du site Nord » s\'escalade aux porteurs de acces:responsable-nord pour qui il vaut (["N102","N103"])',
      'acces:DemandeAcces : après refuser par hugo, la notification acces:acces-refuse va aux porteurs de acces:responsable-nord pour qui il vaut (["N103"])',
      // Sans la référence non plus (décision 9c) : les désignations sur une entité cloisonnée tombent aussi.
      ...DESIGNATIONS_9C,
    ]);
  });

  test('mutant : la décision d\'un approbateur désigné par rôle ignore le for (rôles de l\'annuaire)', async () => {
    const bilan = await controler({ alterer: (moteur) => { moteur.rolesPourDecider = (s) => moteur.annuaire.get(s.login)?.roles ?? []; } });
    assert.deepEqual(echecs(bilan), ['acces:DemandeAcces : hugo, approbateur de l\'étape « Chef sécurité du site Nord » muté par nora à DG après l\'ouverture du circuit, ne décide plus (tâche retirée, canDecide faux, valider refusée en 403)']);
  });

  test('mutant : includeDescendants ignoré (la structure seule)', async () => {
    const bilan = await controler({ modeleDuMoteur: avecFor((roles) => { for (const r of Object.values(roles)) if (r.for) r.for.includeDescendants = false; }) });
    const e = echecs(bilan);
    assert.ok(e.includes('lea : les rôles de module de la session sont ceux qui valent pour lui (["acces:demandeur-materiel","acces:demandeur-nord"])'), e.join(' | '));
    assert.ok(e.includes('hugo : les rôles de module de la session sont ceux qui valent pour lui (["acces:chef-securite-nord"])'), e.join(' | '));
  });

  test('mutant : la structure seule prise pour ses descendants', async () => {
    const bilan = await controler({ modeleDuMoteur: avecFor((roles) => { roles['acces:responsable-nord'].for.includeDescendants = true; }) });
    const e = echecs(bilan);
    assert.ok(e.includes('marc : les rôles de module de la session sont ceux qui valent pour lui (["acces:demandeur-nord","acces:responsable-materiel"])'), e.join(' | '));
    assert.ok(e.includes('marc : la transition clore de acces:DemandeAcces lui est retirée (rôle acces:responsable-nord réservé à une autre structure)'), e.join(' | '));
  });

  test('mutant : rôles figés à la première requête (un changement de rattachement attend)', async () => {
    const bilan = await controler({
      alterer: (moteur) => {
        const vraie = moteur.session.bind(moteur);
        const figees = new Map();
        moteur.session = (id) => { if (!figees.has(id)) figees.set(id, vraie(id)); return figees.get(id); };
      },
    });
    assert.deepEqual(echecs(bilan), [
      'acces:DemandeAcces : hugo, approbateur de l\'étape « Chef sécurité du site Nord » muté par nora à DG après l\'ouverture du circuit, ne décide plus (tâche retirée, canDecide faux, valider refusée en 403)',
      'marc : rattaché par nora à SITE-NORD, il a le rôle acces:responsable-nord dès la requête suivante',
    ]);
  });

  test('mutant : garde de l\'écriture de l\'organisation absente', async () => {
    const bilan = await controler({ alterer: (moteur) => { moteur.garderOrganisation = () => {}; } });
    assert.deepEqual(echecs(bilan), [
      'nora ne modifie pas son propre rattachement (403), malgré son droit d\'écrire celui des autres',
      'nora ne change pas l\'identifiant de connexion de sa propre fiche (403) : ce serait quitter son rattachement',
      'nora ne donne pas son identifiant de connexion à la fiche de A001 (403) : ce serait prendre son rattachement',
      'nora ne renomme pas DG, la structure de son propre rattachement (403)',
      'rita ne renomme pas SITE-SUD, la structure de son propre rattachement (403)',
      'rita ne renomme pas SITE-NORD, que désigne un rôle réservé qu\'il porte (403)',
      'rita ne déplace pas SITE-SUD sous ETU : son propre rattachement en dépend (403)',
    ]);
  });

  // La garde, sauf qu'elle ne voit pas le changement d'identifiant de connexion d'une fiche (décision 5 contournée).
  test('mutant : garde aveugle au changement d\'identifiant de connexion', async () => {
    const login = modele.app.auth.user.login;
    const bilan = await controler({
      alterer: (moteur) => {
        const vraie = moteur.garderOrganisation.bind(moteur);
        moteur.garderOrganisation = (s, ref, op, av, ap, roles) => vraie(s, ref, op, av, op === 'update' ? { ...ap, [login]: av[login] } : ap, roles);
      },
    });
    assert.deepEqual(echecs(bilan), [
      'nora ne change pas l\'identifiant de connexion de sa propre fiche (403) : ce serait quitter son rattachement',
      'nora ne donne pas son identifiant de connexion à la fiche de A001 (403) : ce serait prendre son rattachement',
    ]);
  });

  // La garde, sauf qu'elle ne voit pas qu'une structure change de parent, de clé ou de niveau.
  test('mutant : garde aveugle au déplacement et au renommage d\'une structure', async () => {
    const o = modele.organization;
    const champs = [o.parent, modele.entities[o.entity].key, o.level].filter(Boolean);
    const bilan = await controler({
      alterer: (moteur) => {
        const vraie = moteur.garderOrganisation.bind(moteur);
        moteur.garderOrganisation = (s, ref, op, av, ap, roles) => vraie(s, ref, op, av,
          op === 'update' && ref === o.entity ? { ...ap, ...Object.fromEntries(champs.map((c) => [c, av[c]])) } : ap, roles);
      },
    });
    assert.deepEqual(echecs(bilan), [
      'nora ne renomme pas DG, la structure de son propre rattachement (403)',
      'rita ne renomme pas SITE-SUD, la structure de son propre rattachement (403)',
      'rita ne renomme pas SITE-NORD, que désigne un rôle réservé qu\'il porte (403)',
      'rita ne déplace pas SITE-SUD sous ETU : son propre rattachement en dépend (403)',
    ]);
  });

  test('mutant : boucle de parent acceptée', async () => {
    const bilan = await controler({ alterer: (moteur) => { moteur.formeUneBoucle = () => false; } });
    assert.deepEqual(echecs(bilan), ['nora : SITE-NORD ne peut pas dépendre de ANT-SEC-N, qui en dépend (422, cycle)']);
  });

  test('un jeu d\'essai sans enregistrement pour ouvrir le circuit le dit, au lieu de passer en silence', async () => {
    const e = structuredClone(essai);
    e.data = e.data.filter((b) => b.entity !== 'acces:DemandeAcces');
    const bilan = await controler({ essaiDuMoteur: e, essaiControle: e });
    assert.deepEqual(echecs(bilan), [
      'acces:DemandeAcces : la désignation par acces:chef-securite-nord se joue sur un enregistrement du jeu d\'essai (une transition vers SOUMISE accordée à un persona)',
      'acces:DemandeAcces : la notification de refuser se joue sur un enregistrement du jeu d\'essai (un persona qui la déclenche)',
    ]);
  });
});

// Cloisonnement des données (étape 6 : sections 9 et 12, décision 9) : un mutant par canal et par forme de
// portée. « sansPortee(m) » fausse la portée de tous les rôles pendant la seule méthode m du moteur (le canal) ;
// une forme se fausse par le modèle qu'exécute le moteur, les contrôles restant ceux du vrai modèle.
describe('famille « portee » sur dataScope', () => {
  const sansPortee = (...methodes) => (moteur) => {
    const ensemble = moteur.ensembleDuRole.bind(moteur);
    let ouvert = 0;
    moteur.ensembleDuRole = (...a) => (ouvert ? { tout: true } : ensemble(...a));
    for (const nom of methodes) {
      const vraie = moteur[nom].bind(moteur);
      moteur[nom] = (...a) => { ouvert++; try { return vraie(...a); } finally { ouvert--; } };
    }
  };
  const avecPortee = (role, scope) => { const m = structuredClone(modele); m.moduleRoles[role].scope = scope; return m; };
  const contient = (e, attendus) => { for (const a of attendus) assert.ok(e.includes(a), `${a} — échecs : ${e.join(' | ')}`); };
  const seulement = (e, motif) => assert.ok(e.length > 0 && e.every((d) => motif.test(d)), `échecs inattendus : ${e.join(' | ')}`);

  test('le modèle intact passe chaque canal et chaque forme de portée', async () => {
    const bilan = await controler();
    assert.ok(bilan.ok, rapportControles(bilan));
    const descriptions = bilan.controles.map((c) => c.description);
    for (const motif of [/montre exactement les lignes de la portée/, /montre au plus les lignes de la portée/, /portée structure de .* exclut/, /portée descendants de .* voit .* structure fille/,
      /portée descendants de .* ne voit pas .* sœur/, /portée \{ level: SITE \} de .* voit .* sans dépendre de/, /portée \{ level: SITE \} de .* ne voit pas .* d'un autre SITE/,
      /la recherche .* ne sort pas la ligne hors de sa portée/, /le filtre .* ne sort pas la ligne/, /triée par/, /la fiche de .* refusée, hors de sa portée \(404\)/,
      /l'agrégat de .* compte/, /ne sert que ses cibles visibles/, /GET …\/equipementsConcernes/, /vaut par défaut sa structure de rattachement/, /hors de sa portée, lui est refusé \(403\)/,
      /déplacer .* hors de sa portée/, /sortirait de sa portée : refusée/, /répond comme un identifiant inexistant/, /fields=.* omet la suite/, /un tri sur .* est refusé \(403\)/,
      /dont la portée couvre la ligne/, /un filtre « in » sur equipementsConcernes .* est refusé \(400\)/, /désignée par son id hors de sa portée, répond comme un identifiant inexistant \(404\)/]) {
      assert.ok(descriptions.some((d) => motif.test(d)), `aucun contrôle ne répond à ${motif}`);
    }
  });

  test('mutant : la liste ignore la portée', async () => {
    const e = echecs(await controler({ alterer: sansPortee('lister') }));
    contient(e, [
      'lea : la liste de acces:Equipement montre exactement les lignes de la portée de ses rôles ({ level: SITE } de acces:demandeur-materiel) : ["Escabeau","Perceuse","Vidéoprojecteur"]',
      'lea : la recherche « Groupe électrogène » dans acces:Equipement ne sort pas la ligne hors de sa portée (SITE-SUD)',
      'lea : le filtre libelle = « Groupe électrogène » sur acces:Equipement ne sort pas la ligne hors de sa portée',
      'ines : GET …/equipementsConcernes de Cartouches d\'encre ne liste que ses cibles visibles',
    ]);
    assert.ok(!e.some((d) => /fiche de|agrégat/.test(d)), e.join(' | '));
  });

  test('mutant : la fiche ignore la portée', async () => {
    const e = echecs(await controler({ alterer: sansPortee('visible') }));
    // La validation à blanc d'un enregistrement caché avec une transition passe aussi par visible.
    seulement(e, /(la fiche de .* lui est refusée, hors de sa portée \(404\)|\(\?transition=.*\) de .* désignée par son id hors de sa portée, répond comme un identifiant inexistant \(404\))$/);
    contient(e, ['vera : la fiche de Gants de manutention (acces:DemandeMateriel, ANT-LOG-N) lui est refusée, hors de sa portée (404)']);
  });

  test('mutant : l\'agrégat ignore la portée', async () => {
    const e = echecs(await controler({ alterer: sansPortee('agreger') }));
    seulement(e, /l'agrégat de .* compte \d+ ligne\(s\), celles de sa portée$/);
    contient(e, ['marc : l\'agrégat de acces:Equipement compte 1 ligne(s), celles de sa portée']);
  });

  test('mutant : la création ignore la portée', async () => {
    const e = echecs(await controler({ alterer: sansPortee('creer') }));
    contient(e, ['yann : créer acces:Equipement dans DG, hors de sa portée, lui est refusé (403)', 'zoe : créer acces:Equipement dans DG, hors de sa portée, lui est refusé (403)']);
    assert.ok(!e.some((d) => /lui est permis \(201\)/.test(d)), e.join(' | '));
  });

  test('mutant : la modification ignore la portée', async () => {
    const e = echecs(await controler({ alterer: sansPortee('modifier') }));
    contient(e, ['yann : déplacer Perceuse (acces:Equipement) hors de sa portée par structure lui est refusé (403)']);
  });

  test('mutant : la transition ignore la portée', async () => {
    const e = echecs(await controler({ alterer: sansPortee('transition') }));
    contient(e, ['yann : la transition expedier de Escabeau (SITE-NORD vers DG) sortirait de sa portée : refusée (403)', 'zoe : la transition expedier de Groupe électrogène (SITE-SUD vers DG) sortirait de sa portée : refusée (403)']);
    assert.ok(!e.some((d) => /reste dans sa portée/.test(d)), e.join(' | '));
  });

  test('mutant : la relation directe ne prend pas la structure de l\'utilisateur par défaut', async () => {
    const e = echecs(await controler({
      alterer: (moteur) => { const vraie = moteur.defaut.bind(moteur); moteur.defaut = (ref, nom, m, b, s) => vraie(ref, nom, m, b, s && !s.systeme ? { ...s, login: null } : s); },
    }));
    assert.deepEqual(e, [
      'yann : à la création, structure de acces:Equipement vaut par défaut sa structure de rattachement (ANT-SEC-N)',
      'zoe : à la création, structure de acces:Equipement vaut par défaut sa structure de rattachement (SITE-SUD)',
    ]);
  });

  test('mutant 9a : une cible hors portée admise à l\'écriture d\'une relation', async () => {
    const e = echecs(await controler({ alterer: (moteur) => { moteur.cibleAdmise = () => true; } }));
    seulement(e, /répond comme un identifiant inexistant$/);
    for (const canal of ['la modification de equipement ', 'la validation à blanc de equipement ', 'la validation de l\'étape 1 de acces:materiel-assistant', 'la modification de equipementsConcernes'])
      assert.ok(e.some((d) => d.includes(canal)), `${canal} — ${e.join(' | ')}`);
  });

  test('mutant 9b : la suite d\'un chemin au-delà d\'une entité cloisonnée se lit', async () => {
    const e = echecs(await controler({ alterer: (moteur) => { moteur.estCloisonnee = () => false; } }));
    assert.deepEqual(e, [
      'ines : fields=equipement.libelle sur acces:DemandeMateriel omet la suite au-delà de equipement, vers l\'entité cloisonnée acces:Equipement',
      'lea : un filtre sur equipement.libelle (acces:DemandeMateriel) est refusé (403), au-delà d\'une relation vers une entité cloisonnée',
      'lea : un tri sur equipement.libelle (acces:DemandeMateriel) est refusé (403), au-delà d\'une relation vers une entité cloisonnée',
      'lea : un agrégat regroupé par equipement.libelle (acces:DemandeMateriel) est refusé (403), au-delà d\'une relation vers une entité cloisonnée',
    ]);
  });

  test('9b : la règle d\'un filtre du client qui lit au-delà de la relation est refusée (400), et son mutant', async () => {
    const m = structuredClone(modele);
    m.rules['acces:parEquipement'] = { module: 'acces', name: 'parEquipement', usage: 'filter', entity: 'acces:DemandeMateriel', kind: 'expr', expr: { '==': [{ var: 'equipement.libelle' }, 'Perceuse'] } };
    const intact = await controler({ modeleDuMoteur: m, modeleControle: m });
    const motif = /un filtre du client qui appelle acces:parEquipement, qui lit au-delà de equipement, est refusé \(400\)/;
    assert.ok(intact.controles.some((c) => c.ok && motif.test(c.description)), rapportControles(intact));
    const e = echecs(await controler({ modeleDuMoteur: m, modeleControle: m, alterer: (moteur) => { moteur.estCloisonnee = () => false; } }));
    assert.ok(e.some((d) => motif.test(d)), e.join(' | '));
  });

  test('9c : la notification d\'un abonnement par roleMembers est réduite à la portée, et son mutant', async () => {
    const m = structuredClone(modele);
    m.events['acces:EquipementCree'] = { module: 'acces', name: 'EquipementCree', label: 'Équipement créé', version: 1, entity: 'acces:Equipement',
      payload: { libelle: { type: 'text', from: 'libelle' } }, lifecycle: { on: 'created' }, exported: false, external: false, delivery: { orderedByEntity: true, retries: 0, deadLetter: false } };
    m.subscriptions.push({ id: 'acces:prevenirLesResponsables', module: 'acces', feature: 'acces:gerer-equipements', label: 'Prévenir les responsables',
      event: 'acces:EquipementCree', reaction: { notify: { to: { rule: 'acces:responsablesDesMoyens' }, template: 'acces:materiel-refuse' } } });
    const intact = await controler({ modeleDuMoteur: m, modeleControle: m });
    const motif = /: à la création de acces:Equipement dans .*, l'abonnement acces:prevenirLesResponsables notifie les porteurs de acces:responsable-materiel dont la portée couvre la ligne/;
    assert.ok(intact.controles.some((c) => c.ok && motif.test(c.description)), rapportControles(intact));
    assert.ok(intact.ok, rapportControles(intact));
    const e = echecs(await controler({ modeleDuMoteur: m, modeleControle: m, alterer: (moteur) => { moteur.avecReferenceDeDesignation = (reference, fn) => fn(); } }));
    assert.equal(e.length, 1, e.join(' | '));
    assert.match(e[0], motif);
  });

  test('mutant 9c : la désignation ignore l\'enregistrement de référence', async () => {
    const e = echecs(await controler({ alterer: (moteur) => { const vraie = moteur.membresDuRole.bind(moteur); moteur.membresDuRole = (role) => vraie(role); } }));
    assert.deepEqual(e, DESIGNATIONS_9C);
  });

  test('mutants : la tâche ne porte pas la structure de la ligne, ou en porte une autre', async () => {
    const attendu = /^acces:DemandeMateriel : la tâche de \w+ sur l'étape .* porte la structure de la ligne \(.+\)$/;
    const intact = (await controler()).controles.filter((c) => attendu.test(c.description));
    assert.equal(intact.length, 1);
    for (const fausse of [undefined, { id: 'x', _display: 'Site Sud' }]) {
      const e = echecs(await controler({ alterer: (moteur) => { moteur.structureLisible = () => fausse; } }));
      assert.deepEqual(e, [intact[0].description]);
    }
  });

  test('mutant 9d : la fiche sert toutes les cibles d\'une relation multiple', async () => {
    const e = echecs(await controler({
      alterer: (moteur) => {
        const presenter = moteur.presenter.bind(moteur);
        const cibleVisible = moteur.cibleVisible.bind(moteur);
        let ouvert = 0;
        moteur.cibleVisible = (...a) => (ouvert ? true : cibleVisible(...a));
        moteur.presenter = (...a) => { ouvert++; try { return presenter(...a); } finally { ouvert--; } };
      },
    }));
    assert.deepEqual(e, ['ines', 'marc', 'yann'].map((p) => `${p} : equipementsConcernes de Cartouches d'encre (acces:DemandeMateriel) ne sert que ses cibles visibles (["Perceuse"] sur 2)`));
  });

  test('mutant 9b/9d : un filtre ou un tri du client traverse une relation vers plusieurs (évalué sur toutes les cibles)', async () => {
    const e = echecs(await controler({ alterer: (moteur) => { moteur.refuserCheminsVersPlusieurs = () => {}; } }));
    const attendus = ['ines', 'marc', 'nora', 'rita', 'yann'].flatMap((p) => [
      `${p} : un filtre « in » sur equipementsConcernes (acces:DemandeMateriel) est refusé (400) : un filtre ne suit que les relations vers un enregistrement`,
      `${p} : un filtre sur equipementsConcernes.0.libelle (acces:DemandeMateriel) est refusé (400) : un filtre ne suit que les relations vers un enregistrement`,
      `${p} : un tri sur equipementsConcernes.0.libelle (acces:DemandeMateriel) est refusé (400) : un filtre ne suit que les relations vers un enregistrement`,
      `${p} : un agrégat filtré par « in » sur equipementsConcernes (acces:DemandeMateriel) est refusé (400) : un filtre ne suit que les relations vers un enregistrement`,
    ]);
    assert.deepEqual(e, attendus);
  });

  test('mutant 9a : la validation à blanc traite un identifiant inexistant comme une création', async () => {
    const e = echecs(await controler({
      alterer: (moteur) => {
        const verifier = moteur.verifier.bind(moteur);
        moteur.verifier = (session, ref, entree, options) => (entree?.id && !moteur.magasin.lire(ref, entree.id) ? verifier(session, ref, { ...entree, id: undefined }, options) : verifier(session, ref, entree, options));
      },
    }));
    assert.ok(e.length >= 2, e.join(' | '));
    seulement(e, /la validation à blanc.* désignée par son id hors de sa portée, répond comme un identifiant inexistant \(404\)$/);
  });

  test('forme structure prise pour descendants', async () => {
    const e = echecs(await controler({ modeleDuMoteur: avecPortee('acces:correspondant-materiel', 'descendants') }));
    contient(e, [
      'theo : la portée structure de acces:correspondant-materiel exclut Gants de manutention de ANT-LOG-N, structure fille de SITE-NORD',
      'vera : la portée structure de acces:correspondant-materiel exclut Lampes torches de ANT-SEC-S, structure fille de SITE-SUD',
    ]);
  });

  test('forme descendants prise pour structure, puis pour all', async () => {
    contient(echecs(await controler({ modeleDuMoteur: avecPortee('acces:responsable-materiel', 'structure') })),
      ['ines : la portée descendants de acces:responsable-materiel voit Perceuse de ANT-LOG-N, structure fille de SITE-NORD']);
    contient(echecs(await controler({ modeleDuMoteur: avecPortee('acces:responsable-materiel', 'all') })), [
      'ines : la portée descendants de acces:responsable-materiel ne voit pas Groupe électrogène de SITE-SUD, sœur de SITE-NORD',
      'marc : la portée descendants de acces:responsable-materiel ne voit pas Vidéoprojecteur de ANT-SEC-N, sœur de ANT-LOG-N',
    ]);
  });

  test('forme { level } prise pour descendants (depuis le rattachement), puis pour all', async () => {
    contient(echecs(await controler({ modeleDuMoteur: avecPortee('acces:demandeur-materiel', 'descendants') })), [
      'lea : la portée { level: SITE } de acces:demandeur-materiel voit Escabeau de SITE-NORD, dans SITE-NORD sans dépendre de ANT-LOG-N',
      'paul : la portée { level: SITE } de acces:demandeur-materiel voit Groupe électrogène de SITE-SUD, dans SITE-SUD sans dépendre de ANT-SEC-S',
    ]);
    contient(echecs(await controler({ modeleDuMoteur: avecPortee('acces:demandeur-materiel', 'all') })),
      ['lea : la portée { level: SITE } de acces:demandeur-materiel ne voit pas Groupe électrogène de SITE-SUD, d\'un autre SITE']);
  });

  test('forme all prise pour structure', async () => {
    const e = echecs(await controler({ modeleDuMoteur: avecPortee('acces:controleur-materiel', 'structure') }));
    assert.ok(e.some((d) => d.startsWith('nora : la liste de acces:Equipement montre exactement les lignes de la portée de ses rôles (all de acces:controleur-materiel)')), e.join(' | '));
  });
});
