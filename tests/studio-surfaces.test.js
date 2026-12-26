// Surfaces de saisie des objets (étape 6 de docs/conception-edition-directe.md, section 6) : fiche d'une liste de
// valeurs, index relu par module, réponse de la saisie dont la page se redessine (décision 16), relecture d'un
// brouillon repliée par module puis par élément ; dans Chromium, une saisie de chaque sorte de la section 6 sur
// guichet-epreuve, créations comprises, la confirmation chiffrée, la garde, le focus gardé sous un champ, la
// recherche dans une liste de plus de vingt choix, sans défilement horizontal à 1 360 et 390 px.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { dossierBrouillon } from '../src/assistant/brouillon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const SALLE = { sorte: 'entite', module: 'reservations', nom: 'Salle' };

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-surfaces-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = (exemple = 'gestion-salles') => {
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
    return { status: r.status, corps: json, octets: Buffer.byteLength(texte) };
  };
  const fiche = async (e) => {
    const q = new URLSearchParams(Object.entries(e).filter(([, v]) => v !== undefined));
    const f = await appeler('GET', `/api/modele/element?${q}`);
    assert.equal(f.status, 200, JSON.stringify(f.corps));
    return f.corps;
  };
  try { return await fn({ studio, appeler, fiche }); } finally { await studio.fermer(); }
}

test('fiche d\'une liste de valeurs : valeurs, forme, « Utilisé par » (attributs et cycles) ; adresse et recherche', async () => {
  await avecStudio(copie(), async ({ appeler, fiche }) => {
    const f = await fiche({ sorte: 'enumeration', module: 'reservations', nom: 'StatutReservation' });
    assert.equal(f.sorte, 'enumeration');
    assert.ok(f.valeurs.length >= 2 && f.valeurs.every((v) => typeof v.code === 'string' && typeof v.label === 'string'));
    assert.ok(['longue', 'courte'].includes(f.forme));
    assert.equal(typeof f.empreinteElement, 'string');
    const causes = new Set(f.utilisePar.flatMap((l) => l.causes));
    assert.ok(causes.has('liste'), `la liste est prise par un attribut (${[...causes]})`);
    const attribut = f.utilisePar.find((l) => l.causes.includes('liste'));
    assert.deepEqual(attribut.attributs, [{ nom: 'statut', label: 'Statut' }]);
    assert.ok(causes.has('etats'), 'un cycle de vie lit ses états dans cette liste');
    // Adresse aller-retour et recherche par libellé.
    const e = { sorte: 'enumeration', module: 'reservations', nom: 'StatutReservation' };
    assert.equal(adresseDe(e), '#/modele/objets/reservations/listes/StatutReservation');
    assert.deepEqual(elementDeLAdresse(adresseDe(e)), e);
    const r = await appeler('GET', '/api/modele/recherche?q=StatutReservation');
    assert.ok(r.corps.resultats.some((x) => x.sorte === 'enumeration' && x.nom === 'StatutReservation'), JSON.stringify(r.corps).slice(0, 400));
    // Liste introuvable : 404.
    assert.equal((await appeler('GET', '/api/modele/element?sorte=enumeration&module=reservations&nom=Absente')).status, 404);
  });
});

test('fiche d\'une entité : définition, listes du module et valeurs des seules listes que prennent ses attributs ; fiche d\'un module : ses listes ; versions du catalogue dans l\'application', async () => {
  await avecStudio(copie(), async ({ fiche }) => {
    const r = await fiche({ sorte: 'entite', module: 'reservations', nom: 'Reservation' });
    assert.equal(r.definition.attributes.statut.enum, 'StatutReservation');
    const liste = r.listes.find((l) => l.nom === 'StatutReservation');
    assert.ok(liste.valeurs.length >= 2, 'valeurs de la liste prise par « statut »');
    const s = await fiche(SALLE);
    assert.equal(s.listes.find((l) => l.nom === 'StatutReservation').valeurs, undefined, 'la salle ne prend pas cette liste');
    const m = await fiche({ sorte: 'module', module: 'reservations' });
    assert.deepEqual(m.enumerations.map((x) => x.nom), ['StatutReservation']);
    // Les versions du catalogue valent pour tout le projet : elles se règlent sur la page « Application ».
    assert.equal(m.versionsCatalogue, undefined);
    const a = await fiche({ sorte: 'application' });
    assert.ok(a.catalogue.some((c) => c.declare && c.version), 'version suivie de chaque module déclaré');
  });
});

test('index relu par module (?modules=) ; réponse d\'une saisie : modules touchés, état réduit du projet et fiche à jour', async () => {
  await avecStudio(copie('guichet-epreuve'), async ({ appeler, fiche }) => {
    const entier = await appeler('GET', '/api/modele/index');
    const partiel = await appeler('GET', '/api/modele/index?modules=acces');
    assert.equal(partiel.corps.partiel, true);
    assert.deepEqual(partiel.corps.modules.map((m) => m.nom), ['acces']);
    assert.deepEqual(partiel.corps.ordre, entier.corps.modules.map((m) => m.nom));
    assert.equal(partiel.corps.empreinte, entier.corps.empreinte);
    assert.ok(partiel.octets < entier.octets / 2, `index d'un module (${partiel.octets}) bien plus léger que l'index entier (${entier.octets})`);
    const zone = { sorte: 'entite', module: 'acces', nom: 'ZoneDemandee' };
    const f = await fiche(zone);
    const r = await appeler('POST', '/api/saisies', { element: zone, empreinteElement: f.empreinteElement, operation: { op: 'modifierAttribut', module: 'acces', entite: 'ZoneDemandee', attribut: 'justification', changements: { label: 'Motif de la demande' } } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.deepEqual(r.corps.touches, { modules: ['acces'], global: false });
    assert.equal(r.corps.projet.empreinte, r.corps.empreinte, 'état réduit du projet après la saisie');
    assert.equal(r.corps.projet.brouillon.id, r.corps.brouillon.id);
    assert.equal(r.corps.projet.brouillon.saisies.annuler.numero, r.corps.ligne.numero);
    const projet = await appeler('GET', '/api/projet');
    assert.deepEqual(r.corps.projet, projet.corps, 'même état que GET /api/projet');
    assert.equal(r.corps.fiche.definition.attributes.justification.label, 'Motif de la demande');
    // Une seconde saisie, depuis l'empreinte rendue : pas de faux 409, l'index « où est utilisé » mis à jour par
    // fichier rend la même fiche qu'un studio relancé.
    const r2 = await appeler('POST', '/api/saisies', { element: zone, empreinteElement: r.corps.empreinteElement, operation: { op: 'modifierEntite', module: 'acces', entite: 'ZoneDemandee', changements: { description: 'Zone du bâtiment demandée.' } } });
    assert.equal(r2.status, 200, JSON.stringify(r2.corps));
    assert.deepEqual(r2.corps.fiche.utilisePar, f.utilisePar);
  });
});

test('relecture d\'un brouillon : chaque changement porte son groupe (module, élément, libellés)', async () => {
  await avecStudio(copie(), async ({ appeler, fiche }) => {
    const f = await fiche(SALLE);
    const r = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: f.empreinteElement, operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'Places' } } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const rel = await appeler('GET', '/api/brouillon/relecture');
    assert.equal(rel.status, 200);
    const c = rel.corps.changements.find((x) => x.groupe?.element?.nom === 'Salle');
    assert.ok(c, JSON.stringify(rel.corps.changements.map((x) => x.groupe)));
    assert.deepEqual(c.groupe, { module: 'reservations', moduleLabel: 'Réservations', element: SALLE, elementLabel: 'Salle' });
  });
});

// ---- Navigateur ------------------------------------------------------------------------------------
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

async function navigateur(t) {
  try { return await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return null; }
}

/** Attend que la page soit calme (aucun appel en vol, aucune mutation depuis 400 ms). */
async function calme(page, ms = 400) {
  await page.evaluate((ms) => new Promise((ok) => {
    let t = setTimeout(fin, ms);
    const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(fin, ms); });
    function fin() { obs.disconnect(); ok(); }
    obs.observe(document.body, { subtree: true, childList: true, attributes: true });
  }), ms);
}

const debordement = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const listeDuMenu = (page) => page.evaluate(() => {
  const liste = document.querySelector('[data-modele-entite] details[data-menu-actions][open] .studio-menu-liste');
  const r = liste.getBoundingClientRect();
  const c = liste.closest('main, .wf-layout-main').getBoundingClientRect();
  return { dansLaColonne: r.left >= c.left - 0.5 && r.right <= c.right + 0.5, dansLaFenetre: r.left >= 0 && r.right <= document.documentElement.clientWidth };
});

test('navigateur : surfaces d\'un objet sur guichet-epreuve (libellé, case, attribut, relation, contrainte, liste, objet), confirmations chiffrées, 1 360 et 390 px', { skip: raison }, async (t) => {
  const dossier = copie('guichet-epreuve');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
      const problemes = [];
      page.on('pageerror', (e) => problemes.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
      const domaine = () => lireJson(join(dossierBrouillon(dossier), 'modules/acces/domain.json'));
      await page.goto(`${studio.adresse}#/modele/objets/acces/ZoneDemandee`);
      await page.locator('[data-proprietes-entite]').waitFor();
      await calme(page);

      // Menu d'actions : nommé d'après l'objet, ses gestes sont des boutons.
      const menu = page.locator('[data-modele-entite] [data-menu-actions] summary').first();
      assert.match(await menu.getAttribute('aria-label'), /^Actions sur « .+ »$/);
      // Ouvert, sa liste tient dans sa colonne et dans la fenêtre, à 1 360 puis 390 px (relecture de l'étape 9).
      for (const largeur of [1360, 390]) {
        await page.setViewportSize({ width: largeur, height: largeur > 400 ? 900 : 844 });
        await calme(page, 200);
        await menu.click();
        assert.deepEqual(await listeDuMenu(page), { dansLaColonne: true, dansLaFenetre: true }, `menu d'actions à ${largeur} px`);
        await page.keyboard.press('Escape');
      }
      await page.setViewportSize({ width: 1360, height: 900 });
      await calme(page, 200);

      // Libellé au singulier : enregistré à la sortie du champ ; la fiche est redessinée depuis la réponse.
      const singulier = page.locator('[data-cle-champ="entite:acces:ZoneDemandee:singulier"] input');
      await singulier.fill('Zone d\'accès');
      await singulier.press('Tab');
      await page.locator('[data-statut-saisie].est-succes').waitFor();
      // Le focus est dans le champ suivant : pas de redessin sous lui ; il vient quand l'analyste quitte les champs.
      assert.match(await page.locator('[data-titre-fiche]').textContent(), /Zone demandée/);
      await page.locator('[data-titre-fiche]').click();
      await page.waitForFunction(() => document.querySelector('[data-titre-fiche]')?.textContent.includes('Zone d\'accès'));
      assert.equal(domaine().entities.ZoneDemandee.label.singular, 'Zone d\'accès');
      assert.match(await page.locator('[data-statut-saisie]').textContent(), /Enregistré dans le brouillon/);

      // Une case : un comportement.
      await page.locator('[data-cle-champ="entite:acces:ZoneDemandee:history"] input').check();
      await page.waitForFunction(() => document.querySelector('[data-statut-saisie]')?.textContent.includes('historique') || document.querySelector('[data-statut-saisie].est-succes'));
      await calme(page);
      assert.equal(domaine().entities.ZoneDemandee.behaviors?.history, true);

      // Ajouter un attribut (formulaire), puis l'ouvrir : la fiche de l'attribut.
      await menu.click();
      await page.locator('button[data-panneau="attribut:ZoneDemandee"]').click();
      await page.locator('[data-cle-champ="attribut:ZoneDemandee:nom"] input').fill('commentaireSaisie');
      await page.locator('[data-cle-champ="attribut:ZoneDemandee:label"] input').fill('Commentaire');
      await page.locator('[data-formulaire="attribut:ZoneDemandee"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.includes('membre=commentaireSaisie'));
      await page.locator('[data-surface-membre]').waitFor();
      await calme(page);
      assert.equal(domaine().entities.ZoneDemandee.attributes.commentaireSaisie.label, 'Commentaire');

      // Nom technique mal formé : refusé près du champ, sans envoi.
      await menu.click();
      await page.locator('button[data-panneau="attribut:ZoneDemandee"]').click();
      await page.locator('[data-cle-champ="attribut:ZoneDemandee:nom"] input').fill('Mauvais nom');
      await page.locator('[data-cle-champ="attribut:ZoneDemandee:label"] input').fill('Mauvais');
      await page.locator('[data-formulaire="attribut:ZoneDemandee"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.locator('[data-cle-champ="attribut:ZoneDemandee:nom"][error]').waitFor();
      assert.equal(await page.locator('[data-cle-champ="attribut:ZoneDemandee:nom"] input').getAttribute('aria-invalid'), 'true');
      await page.locator('[data-formulaire="attribut:ZoneDemandee"] [data-action="panneau-fermer"]').first().click();

      // Créer une liste pour l'attribut : la liste, puis l'attribut qui la prend.
      await page.locator('[data-surface-membre] [data-menu-actions] summary').click();
      await page.locator('button[data-panneau="liste:commentaireSaisie"]').click();
      await page.locator('[data-cle-champ="liste:commentaireSaisie:valeurs"] textarea').fill('Première valeur\nSeconde valeur');
      await page.locator('[data-formulaire="liste:commentaireSaisie"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.locator('[data-liste-attribut]').waitFor();
      await calme(page);
      const d = domaine();
      assert.equal(d.entities.ZoneDemandee.attributes.commentaireSaisie.type, 'enum');
      const liste = d.entities.ZoneDemandee.attributes.commentaireSaisie.enum;
      assert.deepEqual(d.enums[liste].values.map((v) => v.code), ['PREMIERE_VALEUR', 'SECONDE_VALEUR']);
      // Le geste est une seule ligne du journal : annuler la défait entière (relecture de l'étape 9, remarque 12).
      const derniere = lireJson(join(dossier, '.defar/brouillon/saisies.json')).lignes.at(-1);
      assert.deepEqual([derniere.operation.op, (derniere.suite ?? []).map((o) => o.op)], ['ajouterEnumeration', ['modifierAttribut']]);

      // Fiche de la liste : une valeur de plus.
      await page.locator('[data-liste-attribut] a').click();
      await page.locator('[data-modele-enumeration]').waitFor();
      await calme(page);
      await page.locator('[data-modele-enumeration] [data-menu-actions] summary').click();
      await page.locator('[data-modele-enumeration] button[data-action="panneau-ouvrir"]').first().click();
      await page.locator(`[data-cle-champ="valeur:${liste}:label"] input`).fill('Troisième valeur');
      await page.locator('[data-modele-enumeration] [data-formulaire] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-valeur-liste]').length === 3);
      assert.deepEqual(domaine().enums[liste].values.map((v) => v.code), ['PREMIERE_VALEUR', 'SECONDE_VALEUR', 'TROISIEME_VALEUR']);

      // Relation vers un objet d'un autre module : la liste des cibles passe vingt choix, une recherche la filtre.
      await page.goto(`${studio.adresse}#/modele/objets/acces/ZoneDemandee`);
      await page.locator('[data-proprietes-entite]').waitFor();
      await calme(page);
      await page.locator('[data-modele-entite] [data-menu-actions] summary').first().click();
      await page.locator('button[data-panneau="relation:ZoneDemandee"]').click();
      const recherche = page.locator('[data-chercher-choix="relation:ZoneDemandee:target"] input');
      await recherche.waitFor();
      const avant = await page.locator('[data-cle-champ="relation:ZoneDemandee:target"] option:not([hidden])').count();
      assert.ok(avant > 20, `plus de vingt cibles (${avant})`);
      await recherche.fill('agent');
      const apres = await page.locator('[data-cle-champ="relation:ZoneDemandee:target"] option:not([hidden])').count();
      assert.ok(apres < avant && apres >= 1, `la recherche filtre (${avant} → ${apres})`);
      await page.locator('[data-cle-champ="relation:ZoneDemandee:nom"] input').fill('referent');
      await page.locator('[data-cle-champ="relation:ZoneDemandee:label"] input').fill('Référent');
      const optionAgent = await page.locator('[data-cle-champ="relation:ZoneDemandee:target"] option:not([hidden])', { hasText: /agent/i }).first().textContent();
      await page.locator('[data-cle-champ="relation:ZoneDemandee:target"] select').selectOption({ label: optionAgent });
      await page.locator('[data-formulaire="relation:ZoneDemandee"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.includes('membre=referent'));
      await calme(page);
      assert.match(domaine().entities.ZoneDemandee.relations.referent.target, /:/, 'cible qualifiée par son module');

      // Contrainte guidée : obligatoire sous condition, puis son message modifié.
      await page.goto(`${studio.adresse}#/modele/objets/acces/ZoneDemandee`);
      await page.locator('[data-proprietes-entite]').waitFor();
      await calme(page);
      await page.locator('[data-modele-entite] [data-menu-actions] summary').first().click();
      await page.locator('button[data-panneau="contrainte:ZoneDemandee"]').click();
      await page.locator('[data-cle-champ="contrainte:ZoneDemandee:regle"] select').selectOption({ label: 'obligatoire sous condition' });
      await page.locator('[data-cle-champ="contrainte:ZoneDemandee:field"]').waitFor();
      await page.locator('[data-cle-champ="contrainte:ZoneDemandee:field"] select').selectOption({ index: 1 });
      // La condition porte sur un champ de liste : sa valeur se choisit par son libellé, jamais en texte libre
      // (relecture de l'étape 9, remarque 2) ; les champs déjà remplis sont gardés quand le formulaire se redessine.
      await page.locator('[data-cle-champ="contrainte:ZoneDemandee:condition"] select').selectOption({ label: 'Commentaire' });
      await page.locator('[data-cle-champ="contrainte:ZoneDemandee:valeur"] select').waitFor();
      assert.equal(await page.locator('[data-cle-champ="contrainte:ZoneDemandee:valeur"] input').count(), 0);
      assert.notEqual(await page.locator('[data-cle-champ="contrainte:ZoneDemandee:field"] select').inputValue(), '', 'le champ obligatoire choisi est gardé');
      await page.locator('[data-cle-champ="contrainte:ZoneDemandee:valeur"] select').selectOption({ label: 'Seconde valeur' });
      const nb = (domaine().entities.ZoneDemandee.constraints ?? []).length;
      await page.locator('[data-formulaire="contrainte:ZoneDemandee"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction((nb) => document.querySelectorAll('[data-contrainte]').length === nb + 1, nb);
      await calme(page);
      const contraintes = domaine().entities.ZoneDemandee.constraints;
      assert.equal(contraintes.length, nb + 1);
      assert.equal(contraintes.at(-1).rule, 'requiredIf');
      assert.deepEqual(contraintes.at(-1).when, { '==': [{ var: 'commentaireSaisie' }, 'SECONDE_VALEUR'] }, 'le code de la valeur, pas son libellé');
      assert.match(await page.locator('[data-contrainte]').last().textContent(), /« Commentaire » est « Seconde valeur »/);
      assert.match(await page.locator('[data-contrainte]').last().textContent(), /est obligatoire quand/);

      // Supprimer l'objet : confirmation chiffrée (« Utilisé par »), puis Échap l'annule et rend le focus au menu.
      await page.locator('[data-modele-entite] [data-menu-actions] summary').first().click();
      await page.locator('button[data-action="supprimer-entite"]').click();
      const confirmation = page.locator('[data-confirmation]');
      await confirmation.waitFor();
      assert.equal(await confirmation.getAttribute('role'), 'alertdialog');
      // Le focus initial est sur « Annuler », pas sur le geste destructif (relecture de l'étape 9, remarque 10).
      assert.equal(await page.evaluate(() => document.activeElement?.closest('wf-button')?.dataset.action), 'confirmation-annuler');
      assert.match(await page.locator('[data-confirmation-utilise]').textContent(), /Utilisé par \d+ /);
      // Le menu d'actions s'est refermé : sa liste ne recouvre pas la confirmation (étape 9 : défaut vu sur une capture).
      assert.equal(await page.locator('[data-modele-entite] details[data-menu-actions][open]').count(), 0, 'menu d\'actions refermé');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('[data-confirmation]'));
      assert.ok(domaine().entities.ZoneDemandee, 'rien n\'est supprimé');

      // Supprimer l'attribut créé : confirmé, il disparaît.
      await page.goto(`${studio.adresse}#/modele/objets/acces/ZoneDemandee?membre=commentaireSaisie`);
      await page.locator('[data-surface-membre]').waitFor();
      await calme(page);
      await page.locator('[data-surface-membre] [data-menu-actions] summary').click();
      await page.locator('button[data-action="supprimer-membre"]').click();
      await page.locator('[data-confirmation]').waitFor();
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => !location.hash.includes('membre='));
      await calme(page);
      assert.equal(domaine().entities.ZoneDemandee.attributes.commentaireSaisie, undefined);
      // La ligne d'état de la suppression suit la page vers la fiche de l'objet (remarque 10).
      assert.match(await page.locator('[data-statut-saisie]').first().textContent(), /^Enregistré dans le brouillon : /);

      // Créer un objet depuis le résumé du module : il paraît dans la colonne et sa fiche s'ouvre.
      await page.goto(`${studio.adresse}#/modele/objets/acces`);
      await page.locator('[data-surface-module]').waitFor();
      await calme(page);
      await page.locator('wf-button[data-panneau="creer-entite:acces"]').click();
      // Un nom déjà pris : refusé, dit dans la ligne d'état de la fiche ; rien n'est écrit.
      await page.locator('[data-cle-champ="creer-entite:acces:nom"] input').fill('BadgeVisiteur');
      await page.locator('[data-cle-champ="creer-entite:acces:singulier"] input').fill('Carte de stationnement');
      await page.locator('[data-cle-champ="creer-entite:acces:pluriel"] input').fill('Cartes de stationnement');
      await page.locator('[data-cle-champ="creer-entite:acces:champ"] input').fill('numero');
      await page.locator('[data-cle-champ="creer-entite:acces:champLabel"] input').fill('Numéro');
      const enregistrer = page.locator('[data-formulaire="creer-entite:acces"] wf-button[data-action="formulaire-enregistrer"]');
      await enregistrer.click();
      await page.locator('[data-statut-saisie].est-erreur').waitFor();
      assert.match(await page.locator('[data-statut-saisie]').textContent(), /Non enregistré : L'entité « BadgeVisiteur » existe déjà/);
      await page.locator('[data-cle-champ="creer-entite:acces:nom"] input').fill('CarteStationnement');
      await enregistrer.click();
      await page.waitForFunction(() => location.hash.endsWith('/acces/CarteStationnement'));
      await page.locator('[data-proprietes-entite]').waitFor();
      await calme(page);
      assert.ok(await page.locator('a[href$="/acces/CarteStationnement"]').count() >= 1, 'l\'objet est dans la colonne');
      assert.equal(domaine().entities.CarteStationnement.display, 'numero');
      // … et celle de la création, vers la fiche créée (remarque 4).
      assert.match(await page.locator('[data-statut-saisie]').first().textContent(), /^Enregistré dans le brouillon : /);

      // Aucun débordement horizontal, à 1 360 puis 390 px, sur la fiche ouverte avec ses surfaces.
      assert.equal(await debordement(page), 0);
      await page.setViewportSize({ width: 390, height: 844 });
      await calme(page, 300);
      assert.equal(await debordement(page), 0);
      // Le refus voulu du nom déjà pris est la seule réponse en erreur.
      assert.deepEqual(problemes.filter((p) => !/status of 400/.test(p)), []);
      assert.equal(problemes.length, 1);
    } finally { await nav.close(); }
  }, { wf: WF });
});

test('navigateur : enregistrement à la sortie, redessin différé sous un champ, garde d\'une conversation Proposer (bandeau, lecture seule, « Arrêter »)', { skip: raison }, async (t) => {
  const dossier = copie();
  await avecStudio(dossier, async ({ studio, appeler }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
      const problemes = [];
      page.on('pageerror', (e) => problemes.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
      const saisies = [];
      page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/saisies') saisies.push(r.postDataJSON()); });
      await page.goto(`${studio.adresse}#/modele/objets/reservations/Salle?membre=capacite`);
      await page.locator('[data-surface-membre]').waitFor();
      await calme(page);
      // Taper puis passer au champ suivant : une saisie, le focus reste dans le champ suivant (pas de redessin sous
      // lui), la ligne d'état dit l'enregistrement.
      const label = page.locator('[data-cle-champ="membre:reservations:Salle:capacite:label"] input');
      await label.fill('Nombre de places');
      await label.press('Tab');
      await page.locator('[data-statut-saisie].est-succes').waitFor();
      await calme(page);
      assert.equal(saisies.length, 1);
      assert.equal(saisies[0].operation.changements.label, 'Nombre de places');
      const focus = await page.evaluate(() => document.activeElement?.closest('[data-cle-champ]')?.dataset.cleChamp ?? document.activeElement?.tagName);
      assert.equal(focus, 'membre:reservations:Salle:capacite:type', 'le focus reste dans le champ suivant');
      // Quitter un champ sans l'avoir changé n'envoie rien.
      await label.focus();
      await label.press('Tab');
      await calme(page);
      assert.equal(saisies.length, 1);
      // Hors du champ, la page redessinée montre le nouveau libellé dans la liste des membres.
      await page.locator('h2, h3').first().click();
      await page.waitForFunction(() => [...document.querySelectorAll('[data-modele-entite] a')].some((a) => a.textContent.includes('Nombre de places')));
      // Conversation en mode Proposer : surfaces en lecture seule, bandeau avec « Arrêter », qui l'arrête.
      const c = await appeler('POST', '/api/conversation', { demande: 'Préparer des changements', mode: 'proposer' });
      assert.equal(c.status, 202);
      const bandeau = page.locator('[data-garde-saisie]');
      await bandeau.waitFor();
      assert.equal(await bandeau.getAttribute('title'), 'L\'assistant prépare des changements : vos saisies reprendront à la fin');
      assert.notEqual(await page.locator('[data-cle-champ="membre:reservations:Salle:capacite:label"]').getAttribute('readonly'), null, 'champ en lecture');
      await bandeau.locator('wf-button[data-action="conv-arreter"] button').click();
      await page.waitForFunction(() => !document.querySelector('[data-garde-saisie]'), null, { timeout: 15000 });
      assert.equal(await page.locator('[data-cle-champ="membre:reservations:Salle:capacite:label"]').getAttribute('readonly'), null, 'champ de nouveau saisissable');
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF, optionsMoteur: { script: () => [{ attente: 8000 }, { reponse: 'fini' }] } });
});

test('navigateur : relecture d\'un brouillon de plus de douze changements repliée par module puis par élément, lignes dessinées au dépli', { skip: raison }, async (t) => {
  const dossier = copie();
  await avecStudio(dossier, async ({ studio, appeler, fiche }) => {
    // Quatorze attributs ajoutés à la salle et un libellé de réservation : deux éléments, quinze changements.
    let empreinte = (await fiche(SALLE)).empreinteElement;
    for (let i = 0; i < 14; i += 1) {
      const r = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: empreinte, operation: { op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: `note${i}`, definition: { type: 'text', label: `Note ${i}` } } });
      assert.equal(r.status, 200, JSON.stringify(r.corps));
      empreinte = r.corps.empreinteElement;
    }
    const resa = { sorte: 'entite', module: 'reservations', nom: 'Reservation' };
    const r = await appeler('POST', '/api/saisies', { element: resa, empreinteElement: (await fiche(resa)).empreinteElement, operation: { op: 'modifierEntite', module: 'reservations', entite: 'Reservation', changements: { description: 'Une réservation de salle.' } } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
      const problemes = [];
      page.on('pageerror', (e) => problemes.push(e.message));
      await page.goto(`${studio.adresse}#/brouillon/revue`);
      await page.locator('[data-difference-repliee]').waitFor();
      await calme(page);
      const module = page.locator('[data-groupe-module]');
      assert.equal(await module.count(), 1);
      assert.equal(await module.getAttribute('open'), '');
      assert.match(await module.locator('> summary').textContent(), /15 changements · 2 éléments/);
      const salle = page.locator('[data-groupe-element="reservations|Salle"], [data-groupe-element*="Salle"]').first();
      assert.equal(await salle.getAttribute('open'), null, 'élément replié');
      assert.equal(await salle.locator('[data-changements-element] > *').count(), 0, 'aucune ligne dessinée avant le dépli');
      await salle.locator('> summary').click();
      await page.waitForFunction(() => document.querySelector('[data-groupe-element*="Salle"] [data-changements-element]')?.childElementCount >= 14);
      // Le dépli survit à un redessin.
      await page.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange')));
      await calme(page);
      assert.equal(await page.locator('[data-groupe-element*="Salle"]').first().getAttribute('open'), '');
      await page.setViewportSize({ width: 390, height: 844 });
      await calme(page, 300);
      assert.equal(await debordement(page), 0);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});

test('navigateur : fiche changée ailleurs (409) sous un champ de texte : la valeur tapée est rappelée et se réapplique sur la fiche à jour', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
      await page.goto(`${studio.adresse}#/modele/objets/reservations/Salle`);
      await page.locator('[data-proprietes-entite]').waitFor();
      await calme(page);
      // La première saisie part avec une empreinte périmée, comme depuis un second onglet resté en arrière.
      let premiere = true;
      await page.route('**/api/saisies', async (route) => {
        if (!premiere || route.request().method() !== 'POST') return route.continue();
        premiere = false;
        const corps = JSON.parse(route.request().postData());
        return route.continue({ postData: JSON.stringify({ ...corps, empreinteElement: 'perimee' }) });
      });
      const singulier = page.locator('[data-cle-champ="entite:reservations:Salle:singulier"] input');
      await singulier.fill('Salle de réunion');
      await singulier.press('Tab');
      await page.locator('[data-statut-saisie].est-erreur').waitFor();
      await calme(page);
      assert.match(await page.locator('[data-statut-saisie]').textContent(), /Votre texte : « Salle de réunion »/);
      const reponse = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
      await page.locator('wf-button[data-action="saisie-reappliquer"]').click();
      assert.equal((await reponse).status(), 200);
      await calme(page);
      assert.equal(lireJson(join(dossierBrouillon(dossier), 'modules/reservations/domain.json')).entities.Salle.label.singular, 'Salle de réunion');
      assert.match(await page.locator('[data-statut-saisie]').textContent(), /^Enregistré dans le brouillon/);
    } finally { await nav.close(); }
  }, { wf: WF });
});

test('fiche d\'un cycle : les règles offertes pour l\'approbateur et la condition sont celles de l\'objet du cycle, ou d\'aucun objet', async () => {
  const dossier = copie('guichet-epreuve');
  await avecStudio(dossier, async ({ fiche }) => {
    const f = await fiche({ sorte: 'cycle', module: 'acces', fonctionnalite: 'badge-visiteur', nom: 'workflow' });
    const regles = f.reglesModule;
    assert.ok(Array.isArray(regles));
    assert.equal(regles.some((r) => r.nom === 'chefNiveauAcces'), false, 'une règle de l\'objet NiveauAcces n\'est pas offerte');
    assert.deepEqual(regles.filter((r) => r.entite && r.entite !== 'BadgeVisiteur'), []);
  });
});

test('navigateur : où commencer sans IA (gestion-salles, sans paramètre) : entrée « Paramètres » et « Ajouter un paramètre », « Créer un cycle de vie », lien des fonctionnalités du module', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
      await page.goto(`${studio.adresse}#/modele/cycles/reservations`);
      await page.locator('[data-resume-module="reservations"]').waitFor();
      await calme(page);
      // L'entrée « Paramètres » est au menu, même sans paramètre (relecture de l'étape 9, remarque 5).
      assert.ok(await page.locator('a[href="#/modele/parametres"]').count() >= 1, 'entrée « Paramètres » au menu');
      // Résumé du module sur la page Cycles de vie : « Créer un cycle de vie » mène aux fonctionnalités du module.
      const creer = page.locator('[data-creer-cycle] wf-button');
      assert.equal((await creer.textContent()).trim(), 'Créer un cycle de vie');
      assert.equal(await creer.getAttribute('href'), '#/modele/regles/reservations');
      // « N fonctionnalités » du résumé est un lien vers la même vue.
      assert.ok(await page.locator('[data-comptes-module] a[href="#/modele/regles/reservations"]').count() === 1, 'lien des fonctionnalités');
      // Page Paramètres sans paramètre : le premier s'ajoute depuis la fiche du module.
      await page.goto(`${studio.adresse}#/modele/parametres`);
      await page.locator('wf-button[data-panneau="parametre-nouveau:reservations"]').waitFor();
      // Créer un objet sans taper de nom technique : il est tiré des libellés, comme pour une règle (remarque 8).
      await page.goto(`${studio.adresse}#/modele/objets/reservations`);
      await page.locator('wf-button[data-panneau="creer-entite:reservations"]').click();
      await page.locator('[data-cle-champ="creer-entite:reservations:singulier"] input').fill('Équipement prêté');
      await page.locator('[data-cle-champ="creer-entite:reservations:pluriel"] input').fill('Équipements prêtés');
      await page.locator('[data-cle-champ="creer-entite:reservations:champLabel"] input').fill('Numéro d\'inventaire');
      await page.locator('[data-formulaire="creer-entite:reservations"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/reservations/EquipementPrete'));
      const cree = lireJson(join(dossierBrouillon(dossier), 'modules/reservations/domain.json')).entities.EquipementPrete;
      assert.deepEqual([cree.display, Object.keys(cree.attributes)], ['numeroDInventaire', ['numeroDInventaire']]);
      // La publication se dit en changements et en modules ; les fichiers sont repliés.
      await page.goto(`${studio.adresse}#/brouillon`);
      await page.locator('wf-button[data-action="brouillon-publier"]').click();
      const message = page.locator('.studio-messages wf-alert');
      await message.waitFor();
      await page.getByText('publié dans le projet').first().waitFor();
      assert.doesNotMatch(await message.locator('.wf-alert-body, :scope').first().evaluate((n) => [...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join('')), /domain\.json/);
      assert.match(await message.textContent(), /1 changement publié, dans 1 module\./);
      assert.equal(await message.locator('details.studio-technique summary').textContent(), 'Fichiers du projet écrits');
    } finally { await nav.close(); }
  }, { wf: WF });
});
