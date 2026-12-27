// Surfaces de saisie des cycles de vie, circuits, droits et paramètres (étape 7 de docs/conception-edition-directe.md,
// section 6) : choix portés par les fiches (définition, membres, rôles, règles, organisation, rôles réunissables),
// saisies gardées par la fiche de leur sorte. Les parcours : clients/studio/e2e/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-surfaces-droits-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = (exemple) => {
  n += 1;
  const d = join(temporaire, `${exemple}-${n}`);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

async function avecStudio(dossier, fn, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json };
  };
  const fiche = async (e) => {
    const q = new URLSearchParams(Object.entries(e).filter(([, v]) => v !== undefined));
    const f = await appeler('GET', `/api/modele/element?${q}`);
    assert.equal(f.status, 200, JSON.stringify(f.corps));
    return f.corps;
  };
  // Une saisie gardée par la fiche de `element` (son empreinte relue d'abord).
  const saisir = async (element, operation) => appeler('POST', '/api/saisies', { element, empreinteElement: (await fiche(element)).empreinteElement, operation });
  try { return await fn({ studio, appeler, fiche, saisir }); } finally { await studio.fermer(); }
}

const CYCLE_GS = { sorte: 'cycle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'workflow' };

test('fiches : choix des surfaces d\'un cycle, d\'une fonctionnalité, d\'un rôle, de la matrice, d\'un rôle applicatif et d\'un paramètre', async () => {
  await avecStudio(copie('gestion-salles'), async ({ fiche }) => {
    const w = await fiche(CYCLE_GS);
    assert.equal(w.definition.type, 'workflow');
    assert.ok(w.membres.some((m) => m.nom === 'statut'), 'les champs de l\'objet (champs exigés)');
    assert.ok(w.rolesModule.length >= 2);
    assert.deepEqual(new Set(w.reglesModule.map((r) => r.usage)), new Set(['condition', 'approver']), 'règles de condition et d\'approbateur seulement');
    const avec = await fiche({ sorte: 'fonctionnalite', module: 'reservations', nom: 'reserver-salle' });
    assert.deepEqual(avec.cycle, { nom: 'workflow', label: w.label });
    const sans = await fiche({ sorte: 'fonctionnalite', module: 'reservations', nom: 'gerer-salles' });
    assert.equal(sans.cycle, undefined);
    assert.ok(sans.attributsEtat.some((a) => a.entite === 'Reservation' && a.attribut === 'statut' && a.etats.includes('BROUILLON')), JSON.stringify(sans.attributsEtat));
  });
  await avecStudio(copie('epreuve-cloisonnement'), async ({ fiche }) => {
    const r = await fiche({ sorte: 'role', module: 'acces', nom: 'demandeur-nord' });
    assert.equal(r.definition.for.structure, 'SITE-NORD');
    assert.equal(r.organisation.active, true);
    assert.ok(r.organisation.niveaux.length >= 2 && r.organisation.structures.some((s) => s.cle === 'SITE-NORD'));
    assert.ok(r.fonctionnalitesModule.length >= 4 && r.entitesModule.every((e) => Array.isArray(e.membres)));
    const d = await fiche({ sorte: 'droits', module: 'acces' });
    // La matrice ne porte que ce que ses cases montrent (cible de 22 Ko) : l'accès à un objet se lit sur la fiche du rôle.
    assert.equal(d.saisissable, true);
    assert.equal(d.definition, undefined);
    assert.equal(d.entitesModule, undefined);
    // « Lit les modifications » : seulement pour un objet suivi ; les suppressions, à qui voit tout l'objet.
    const lit = (e, r) => d.entites.find((x) => x.entite === e).lignes.find((l) => l.role === r).apres.modifications;
    assert.equal(lit('Equipement', 'controleur-materiel'), 'Oui, avec les suppressions et les exports');
    assert.equal(lit('Equipement', 'gestionnaire-materiel'), 'Oui, pour ce qu\'il voit');
    assert.equal(d.entites.find((x) => x.entite === 'DemandeAcces').suivie, undefined);
    assert.ok(d.fonctionnalites.lignes.some((l) => l.reglages?.includes('delaiPrevenance')), 'paramètres de chaque rôle sur sa ligne');
    assert.ok(d.fonctionnalites.lignes.some((l) => l.scope !== undefined), 'portée écrite sur sa ligne');
    assert.ok(d.parametresModule.some((p) => p.nom === 'delaiPrevenance'));
    assert.equal(d.organisation.active, true);
    const p = await fiche({ sorte: 'parametre', module: 'acces', nom: 'delaiPrevenance' });
    assert.equal(p.definition.type, 'integer');
    assert.ok(p.rolesModule.length >= 5);
    const app = await fiche({ sorte: 'droitsApplication' });
    assert.ok(app.rolesDisponibles.every((x) => x.cle === `${x.module}:${x.nom}`));
    const [nom] = Object.keys(lireJson(join(racine, 'examples/epreuve-cloisonnement/app.json')).roles);
    const ra = await fiche({ sorte: 'roleApplicatif', nom });
    assert.ok(Array.isArray(ra.definition.includes) && ra.rolesDisponibles.length >= app.rolesDisponibles.length);
  });
});

test('saisies gardées par la fiche de leur sorte : cycle, matrice, rôle, rôle applicatif, paramètre ; une opération sur un autre rôle est refusée', async () => {
  await avecStudio(copie('epreuve-cloisonnement'), async ({ saisir }) => {
    const cycle = { sorte: 'cycle', module: 'acces', fonctionnalite: 'demander-acces', nom: 'workflow' };
    const ok = async (element, operation) => {
      const r = await saisir(element, operation);
      assert.equal(r.status, 200, `${operation.op} : ${JSON.stringify(r.corps)}`);
      return r.corps;
    };
    await ok(cycle, { op: 'modifierTransition', module: 'acces', fonctionnalite: 'demander-acces', transition: 'valider', changements: { roles: ['superviseur'] } });
    await ok(cycle, { op: 'ajouterEtat', module: 'acces', fonctionnalite: 'demander-acces', code: 'EN_ATTENTE', label: 'En attente' });
    const etape = await ok(cycle, { op: 'ajouterEtapeApprobation', module: 'acces', fonctionnalite: 'demander-acces', circuit: 'validation', etape: { label: 'Superviseur', approver: { role: 'superviseur' } } });
    assert.equal(etape.fiche.definition.approvals.validation.steps.length, 2, 'la fiche du cycle rendue porte la définition à jour');
    await ok({ sorte: 'droits', module: 'acces' }, { op: 'accorderFonctionnalite', module: 'acces', role: 'superviseur', fonctionnalite: 'demander-materiel' });
    const role = { sorte: 'role', module: 'acces', nom: 'demandeur-nord' };
    await ok(role, { op: 'conditionnerRole', module: 'acces', role: 'demandeur-nord', structure: 'SITE-NORD', includeDescendants: false });
    const autre = await saisir(role, { op: 'accorderFonctionnalite', module: 'acces', role: 'superviseur', fonctionnalite: 'gerer-equipements' });
    assert.deepEqual([autre.status, autre.corps.code], [400, 'operation-hors-element']);
    await ok({ sorte: 'parametre', module: 'acces', nom: 'delaiPrevenance' }, { op: 'accorderParametre', module: 'acces', role: 'superviseur', parametre: 'delaiPrevenance' });
    await ok({ sorte: 'droitsApplication' }, { op: 'ajouterRoleApplication', role: 'auditeur', label: 'Auditeur', inclut: ['acces:superviseur'] });
    await ok({ sorte: 'roleApplicatif', nom: 'auditeur' }, { op: 'modifierRoleApplication', role: 'auditeur', changements: { description: 'Lit tout.' } });
    await ok({ sorte: 'fonctionnalite', module: 'acces', nom: 'suivre-escalades' }, { op: 'modifierFonctionnalite', module: 'acces', fonctionnalite: 'suivre-escalades', changements: { description: 'Suivi.' } });
  });
});

