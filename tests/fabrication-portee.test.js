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
