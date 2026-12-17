// Bon de livraison et cloisonnement par structure (docs/conception-cloisonnement.md, décision 5, sections 6, 10
// et 13, étape 6) : section « Cloisonnement par structure », réserve sur l'administration de l'organisation,
// lignes « Hors du champ » (src/fabrication/bon-cloisonnement.js) ; rien pour un modèle sans organisation.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { decrireCloisonnement, cloisonnementEnMarkdown, ecritLOrganisation } from '../src/fabrication/bon-cloisonnement.js';
import { bonEnMarkdown } from '../src/fabrication/bon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const resolu = async (nom) => resoudreProjet(await chargerProjet(join(racine, 'examples', nom), { catalogue: CATALOGUE })).modele;
const epreuve = await resolu('epreuve-cloisonnement');

describe('bon : cloisonnement par structure', () => {
  test('la section dit l\'organisation, les entités cloisonnées et leur chemin, les rôles et leur portée', () => {
    const { section } = decrireCloisonnement({ modele: epreuve });
    assert.deepEqual(section.organisation, { entite: 'rh-socle:Structure', parent: 'parent', niveau: 'niveau', personnes: 'rh-socle:Agent', rattachement: 'structure' });
    assert.deepEqual(section.entites, [
      { entite: 'acces:Equipement', chemin: 'structure' },
      { entite: 'acces:DemandeMateriel', chemin: 'demandeur.structure' },
      { entite: 'acces:LigneMateriel', chemin: 'demande.demandeur.structure' },
    ]);
    const parRole = Object.fromEntries(section.roles.map((r) => [r.role, [r.portee, r.reserveA]]));
    assert.deepEqual(parRole['acces:demandeur-materiel'], ['{ level: SITE }', null]);
    assert.deepEqual(parRole['acces:responsable-materiel'], ['descendants', null]);
    assert.deepEqual(parRole['acces:correspondant-materiel'], ['structure', null]);
    assert.deepEqual(parRole['acces:controleur-materiel'], ['all', null]);
    assert.deepEqual(parRole['acces:responsable-nord'], [null, { structure: 'SITE-NORD', descendants: false }]);
    assert.deepEqual(parRole['acces:chef-securite-nord'], [null, { structure: 'SITE-NORD', descendants: true }]);
    assert.equal(parRole['acces:superviseur'], undefined);
    assert.deepEqual(section.capacites, ['dataScope/1', 'organization/1']);
    assert.deepEqual(section.administrateurs, ['rh-socle:administrateur']);
    assert.ok(section.canaux.some((c) => /^formes de portée/.test(c)) && section.canaux.some((c) => /^rôles de la session réduits par for/.test(c)));
  });

  test('réserve : l\'administration de l\'organisation, fonction de confiance, nomme les rôles qui l\'écrivent', () => {
    const { reserves } = decrireCloisonnement({ modele: epreuve });
    assert.equal(reserves.length, 1);
    assert.match(reserves[0], /^Administration de l'organisation : rh-socle:administrateur \(structures ; rôles administrateur\) écrit l'organigramme ou le rattachement des personnes, donc la portée de chacun\. C'est une fonction de confiance/);
    // Rattachement des personnes seul : l'attribut de rattachement en écriture sur l'entité des personnes.
    const m = structuredClone(epreuve);
    m.moduleRoles['rh-socle:administrateur'].entities['rh-socle:Structure'] = { access: 'read', create: false, update: false, delete: false, attributes: {}, filter: null };
    assert.equal(ecritLOrganisation(m, 'rh-socle:administrateur'), 'rh-socle:Agent');
    m.moduleRoles['rh-socle:administrateur'].entities['rh-socle:Agent'] = { access: 'write', create: false, update: true, delete: false, attributes: { structure: 'read' }, filter: null };
    assert.equal(ecritLOrganisation(m, 'rh-socle:administrateur'), null);
    assert.deepEqual(decrireCloisonnement({ modele: m }).reserves, []);
  });

  test('hors du champ : les canaux restés ouverts (section 6) et le hors champ de la section 13', () => {
    const { horsChamp } = decrireCloisonnement({ modele: epreuve });
    assert.equal(horsChamp.length, 11);
    for (const motif of [/_display/, /409 in-use/, /toImplement/, /\(when\)/, /ancien approbateur/, /managerOf/, /GET \/api\/files/, /second axe/, /fournisseur d'identité/, /ne sont pas cloisonnées/, /table de fermeture/]) {
      assert.ok(horsChamp.some((h) => motif.test(h)), `${motif}`);
    }
  });

  test('rendu Markdown : après « Paramètres applicatifs », tableaux des entités et des rôles', () => {
    const { section } = decrireCloisonnement({ modele: epreuve });
    const md = cloisonnementEnMarkdown(section).join('\n');
    assert.match(md, /^## Cloisonnement par structure/);
    assert.match(md, /\| `acces:DemandeMateriel` \| `demandeur\.structure` \|/);
    assert.match(md, /\| \*\*Responsable du site Nord\*\* \(`acces:responsable-nord`\) \| — \| `SITE-NORD` même \|/);
    assert.match(md, /\| \*\*Demandeur de matériel\*\* \(`acces:demandeur-materiel`\) \| `\{ level: SITE \}` \| — \|/);
    assert.match(md, /Capacités d'exécution requises : `dataScope\/1`, `organization\/1`\./);
    const bon = { application: { label: 'Épreuve', version: '0' }, verdict: 'conforme', date: '2026-12-09', cible: { nom: 'reference' }, fabrique: { nom: 'defar', version: '0' }, rangs: [], ilots: [], reserves: [], horsChamp: [], parametres: null, cloisonnement: section };
    const complet = bonEnMarkdown(bon);
    assert.ok(complet.indexOf('## Cloisonnement par structure') < complet.indexOf('## Réserves'));
  });

  test('un modèle sans organisation n\'a ni section, ni réserve, ni ligne hors du champ', async () => {
    for (const nom of ['gestion-salles', 'conges']) assert.deepEqual(decrireCloisonnement({ modele: await resolu(nom) }), { section: null, reserves: [], horsChamp: [] });
  });
});
