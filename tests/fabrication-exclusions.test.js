// Famille de contrôles « exclusions » (docs/conception-exclusion-approbateurs.md, décision 13) : le moteur de référence
// passe tous ses contrôles, et chaque mutant (une cible qui ignore l'option, qui passe l'étape vidée, ou qui ne la
// revérifie pas) est pris.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, rapportControles, FAMILLES } from '../src/fabrication/controles.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const resoudre = async (projet) => resoudreProjet(await chargerProjet(join(racine, 'examples', projet), { catalogue: join(racine, 'examples/catalogue') }));
const sorties = await resoudre('epreuve-documents');
const projetFormulaires = await chargerProjet(join(racine, 'examples/pilote-formulaires'), { catalogue: join(racine, 'examples/catalogue') });
const formulaires = resoudreProjet(projetFormulaires);
const { implementations } = await chargerImplementations(projetFormulaires, formulaires.modele);
const salles = await resoudre('gestion-salles');

/** Contrôles d'un modèle joués sur une cible qui exécute, elle, le modèle « fautif » (le même par défaut). */
function controler({ modele, essai, ressources, implementations: ilots }, { fautif = modele, alterer = () => {} } = {}) {
  const moteur = creerMoteur(fautif, { essai, ressources, implementations: ilots });
  const api = creerApi(moteur);
  alterer(moteur, api);
  return jouerControles({ modele, essai, transport: transportLocal(api), familles: ['exclusions'], ressources });
}
const modifie = (projet, fn) => { const modele = structuredClone(projet.modele); fn(modele.workflows[0].approvals); return modele; };
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);

describe('famille « exclusions »', () => {
  test('la référence passe : le chef ne vise pas la sortie faite pour lui', async () => {
    assert.ok(FAMILLES.exclusions);
    const bilan = await controler(sorties);
    assert.deepEqual(echecs(bilan), [], rapportControles(bilan));
    assert.equal(bilan.total, 4);
  });

  test('en parallèle, chaque approbateur est contrôlé', async () => {
    const modele = modifie(sorties, (a) => { a.visas.mode = 'parallel'; });
    const bilan = await controler({ ...sorties, modele });
    assert.deepEqual(echecs(bilan), [], rapportControles(bilan));
    assert.equal(bilan.total, 8);
  });

  test('un approbateur qui ne lit que les demandes en attente de sa décision : le refus est un 404', async () => {
    const bilan = await controler({ ...formulaires, implementations });
    assert.deepEqual(echecs(bilan), [], rapportControles(bilan));
    assert.ok(bilan.controles.some((c) => /est refusé \(404\)/.test(c.description)));
    // La règle managerOf ne rend jamais la personne elle-même : le mutant se prend sur l'étape désignée par un rôle.
    const modele = structuredClone(formulaires.modele);
    for (const w of modele.workflows) for (const a of Object.values(w.approvals ?? {})) if (a.excludeApprovers) a.steps.shift();
    const fautif = structuredClone(modele);
    for (const w of fautif.workflows) for (const a of Object.values(w.approvals ?? {})) delete a.excludeApprovers;
    const vus = echecs(await controler({ ...formulaires, modele, implementations }, { fautif }));
    assert.ok(vus.some((d) => /n'est pas attendu/.test(d)), vus.join('\n'));
    assert.ok(vus.some((d) => /est refusé/.test(d)), vus.join('\n'));
  });

  test('un circuit sans personne écartée n\'a aucun contrôle', async () => {
    assert.equal((await controler(salles)).total, 0);
  });

  test('mutant « option ignorée » : le bénéficiaire est attendu et vise', async () => {
    const vus = echecs(await controler(sorties, { fautif: modifie(sorties, (a) => { delete a.visas.excludeApprovers; }) }));
    assert.ok(vus.some((d) => /n'est pas attendu/.test(d)), vus.join('\n'));
    assert.ok(vus.some((d) => /est refusé \(403\)/.test(d)), vus.join('\n'));
  });

  test('mutant « étape vidée passée » : la demande avance sans visa', async () => {
    const vus = echecs(await controler(sorties, { alterer: (moteur) => {
      // Une cible qui passe toute étape sans approbateur : l'étape ouverte vide devient « skipped » à l'écriture.
      const { reinitialiser } = moteur;
      moteur.reinitialiser = function avecPassage(...args) {
        const noms = reinitialiser.apply(this, args);
        for (const a of moteur.magasin.tous('_approvals')) {
          if (a.steps[0].status === 'pending' && !a.steps[0].approvers.length) moteur.magasin.remplacer('_approvals', { ...structuredClone(a), steps: a.steps.map((s, i) => (i ? s : { ...s, status: 'skipped' })) });
        }
        return noms;
      };
    } }));
    assert.deepEqual(vus.length, 1, vus.join('\n'));
    assert.match(vus[0], /attend et n'est pas passée/);
  });

  test('un jeu d\'essai où personne n\'approuve le dit en échec, au lieu de se taire', async () => {
    const essai = structuredClone(sorties.essai);
    delete essai.personas.moussa;
    delete essai.personas.fatou;
    const bilan = await controler({ ...sorties, essai });
    assert.equal(bilan.ok, false);
    assert.match(bilan.controles[0].detail, /aucun persona n'est approbateur/);
  });
});
