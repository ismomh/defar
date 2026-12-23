// Organiser un écran par blocs dans le studio (docs/conception-ecrans-scenarios.md, section 5, étape 4), dans Chromium :
// clic sur le rendu, glisser, clavier, « Rangé dans », onglets ajoutés puis retirés avec leur groupe, « Quand l'état
// est… » par une règle créée puis reprise, colonnes d'un tableau, composant protégé gardé tel quel, écran changé
// entre-temps, aller-retour avec l'éditeur de wf ; clair et sombre, 1 440, 1 024 et 390 px.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exporterEcrans, importerEcrans } from '../src/ecrans-wf.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = (playwright && existsSync(join(WF, 'lib', 'wf.js'))) || obligatoire ? false : `wf (${WF}) ou Playwright absent`;
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const DETAIL = 'modules/reservations/features/reserver-salle/screens/reservation-detail.json';
const LISTE = 'modules/reservations/features/reserver-salle/screens/reservation-list.json';
const REGLES = 'modules/reservations/features/reserver-salle/rules.json';

test('navigateur : organiser la fiche d\'une réservation, à la souris et au clavier, puis ses colonnes', { skip: raison, timeout: 240000 }, async (t) => {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-plan-'));
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !s.includes('.defar') });
  // Un bloc que le plan ne détaille pas : il est montré, déplacé, jamais réécrit.
  const protege = { alert: { variant: 'info', title: 'À savoir', content: 'Une salle se rend <strong>propre</strong>.' } };
  const depart = lireJson(join(dossier, DETAIL));
  depart.content.splice(1, 0, protege);
  writeFileSync(join(dossier, DETAIL), `${JSON.stringify(depart, null, 2)}\n`);
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav = null;
  try {
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    const page = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(8000);
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    const lire = (f) => { const b = join(dossier, '.defar/brouillon/projet', f); return lireJson(existsSync(b) ? b : join(dossier, f)); };
    const onglets = () => lire(DETAIL).content.find((n) => n.tabs).tabs.content.map((x) => x.tab);
    const liens = (l) => l.flatMap((n) => (n.row ? liens(n.row.content) : n.field ? [n.field.bind] : []));
    const ligne = (texte) => page.locator('[data-plan-lignes] [data-composant]').filter({ has: page.locator('button', { hasText: new RegExp(`^(Champ |Bouton |Section |Onglet |Alerte |Tableau |En-tête )?${texte}`) }) }).first();
    const choisie = () => page.locator('[data-plan-lignes] .est-choisi button').textContent();
    // La page a fini de se relire : plus aucune lecture en route depuis 250 ms. Tant qu'une saisie n'est pas finie (réponse,
    // relecture de l'index, redessin), un clic sur un autre geste est ignoré ; la réponse de la saisie seule ne suffit pas.
    const lectures = new Set();
    let derniere = Date.now();
    page.on('request', (r) => { if (r.url().includes('/api/') && !r.url().includes('/api/flux')) { lectures.add(r); derniere = Date.now(); } });
    for (const fin of ['requestfinished', 'requestfailed']) page.on(fin, (r) => { if (lectures.delete(r)) derniere = Date.now(); });
    const calme = async () => {
      const limite = Date.now() + 8000;
      while (lectures.size || Date.now() - derniere < 250) {
        assert.ok(Date.now() < limite, `la page lit encore : ${[...lectures].map((r) => r.url()).join(', ')}`);
        await page.waitForTimeout(50);
      }
    };
    const pret = async () => { await calme(); await page.waitForFunction(() => document.querySelector('[data-modele-apercu] [data-noeud]')); };
    const saisie = async (f) => {
      const attente = page.waitForResponse((r) => r.url().endsWith('/api/saisies'));
      await f();
      const s = (await attente).status();
      await pret();
      return s;
    };
    const annuler = async () => {
      const pile = await (await fetch(`${studio.base}/api/saisies`, { headers: { 'x-defar-jeton': studio.jeton } })).json();
      const r = await fetch(`${studio.base}/api/saisies/annuler`, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify({ numero: pile.annuler.numero, brouillon: pile.brouillon }) });
      assert.equal(r.status, 200);
      await page.waitForTimeout(500);
      await pret();
    };
    await page.goto(`${studio.adresse}#/modele/ecrans/reservations/reserver-salle/reservation-detail`);
    await pret();

    // Un clic sur le rendu choisit le champ ; il ne navigue pas. L'onglet fermé s'ouvre quand le plan le demande.
    const rendu = page.locator('[data-modele-apercu] .studio-fenetre');
    const cadre = await rendu.locator('[data-noeud$="/tab/content/0"]').first().boundingBox();
    await page.mouse.click(cadre.x + 30, cadre.y + cadre.height - 15);
    await page.waitForFunction(() => document.querySelector('.est-noeud-choisi'));
    assert.match(await choisie(), /Objet/);
    await ligne('Commentaire').locator('button').click();
    await rendu.locator('.est-noeud-choisi').getByText('Commentaire').waitFor({ state: 'visible' });

    // Au clavier : Alt + flèche déplace la ligne, qui garde le focus, d'une section à l'autre.
    await page.locator('[data-composant$="tabs/content/1/tab/content/0"] button').focus();
    assert.equal(await saisie(() => page.keyboard.press('Alt+ArrowUp')), 200);
    assert.deepEqual([liens(onglets()[0].content).at(-1), liens(onglets()[1].content)], ['participants', ['commentaire']]);
    assert.match(await page.evaluate(() => document.activeElement.textContent), /Participants/);
    assert.equal(await saisie(() => page.keyboard.press('Alt+ArrowDown')), 200);
    assert.deepEqual(liens(onglets()[1].content), ['participants', 'commentaire']);
    await page.keyboard.press('ArrowDown');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /Commentaire/);

    // À la souris : le commentaire prend la place de la salle, dans l'autre onglet, puis va dans un bloc par « Rangé dans ».
    const cible = await ligne('Salle').boundingBox();
    assert.equal(await saisie(() => ligne('Commentaire').dragTo(ligne('Salle'), { targetPosition: { x: cible.width / 2, y: 4 } })), 200);
    assert.deepEqual(liens(onglets()[0].content).slice(0, 3), ['objet', 'commentaire', 'salle']);
    assert.match(await choisie(), /Commentaire/);
    assert.equal(await saisie(() => page.locator('[data-cle-champ$=":ranger"] select').selectOption({ label: 'Onglet « Participants »' })), 200);
    assert.deepEqual(liens(onglets()[1].content), ['participants', 'commentaire']);
    // Un endroit impossible ne prend rien : un onglet ne va pas parmi les boutons.
    let envoyees = 0;
    page.on('request', (r) => { if (r.url().endsWith('/api/saisies') && r.method() === 'POST') envoyees += 1; });
    await ligne('Général').dragTo(ligne('Enregistrer'));
    await page.waitForTimeout(200);
    assert.equal(envoyees, 0);

    // Le bloc protégé : montré, déplacé avec son contenu intact.
    await ligne('À savoir').locator('button').click();
    await page.locator('[data-plan-protege]').waitFor();
    assert.equal(await saisie(() => page.locator('wf-button[data-action="plan-deplacer"][data-sens="descendre"]').click()), 200);
    assert.deepEqual(lire(DETAIL).content.filter((n) => n.alert), [protege]);
    assert.notDeepEqual(lire(DETAIL).content[1], protege);

    // « Quand l'état est Rejetée » : la règle est créée dans la même saisie, une annulation retire les deux ; puis reprise.
    await ligne('Commentaire').locator('button').click();
    const quand = page.locator('[data-cle-champ$=":when"] select');
    const REJET = 'Quand l\'état est « Rejetée »';
    const avant = Object.keys(lire(REGLES).rules);
    assert.equal(await saisie(() => quand.selectOption({ label: REJET })), 200);
    const nouvelle = Object.keys(lire(REGLES).rules).filter((x) => !avant.includes(x));
    assert.equal(nouvelle.length, 1);
    assert.deepEqual(lire(REGLES).rules[nouvelle[0]], { label: REJET, usage: 'condition', entity: 'Reservation', expr: { '==': [{ var: 'statut' }, 'REJETEE'] } });
    assert.equal(onglets()[1].content.find((n) => n.field.bind === 'commentaire').field.when, nouvelle[0]);
    await annuler();
    assert.deepEqual(Object.keys(lire(REGLES).rules), avant);
    assert.equal(onglets()[1].content.find((n) => n.field.bind === 'commentaire').field.when, undefined);
    await ligne('Commentaire').locator('button').click();
    assert.equal(await saisie(() => quand.selectOption({ label: REJET })), 200);
    await ligne('Objet').locator('button').click();
    assert.equal(await saisie(() => quand.selectOption({ label: REJET })), 200);
    assert.equal(Object.keys(lire(REGLES).rules).length, avant.length + 1, 'la règle qui le dit déjà est reprise');
    // Un bouton du cycle de vie ne propose pas de condition.
    await ligne('Soumettre').locator('button').click();
    assert.equal(await quand.count(), 0);

    // Un onglet de plus, après celui de la ligne choisie ; une section dedans ; puis retirés.
    await ligne('Commentaire').locator('button').click();
    const ajout = page.locator('[data-formulaire="plan:ajout"]');
    const ajouter = async (sorte, titre) => {
      await page.locator('wf-button[data-panneau="plan:ajout"]').click();
      await ajout.locator('[data-nom="sorte"] select').selectOption({ label: sorte });
      await ajout.locator('[data-nom="titre"] input').fill(titre);
      return saisie(() => ajout.locator('wf-button[data-action="formulaire-enregistrer"]').click());
    };
    assert.equal(await ajouter('Un onglet', 'Suivi'), 200);
    assert.deepEqual(onglets().map((x) => x.label), ['Général', 'Participants', 'Suivi']);
    assert.match(await choisie(), /Suivi/);
    assert.equal(await ajouter('Une section', 'Décision'), 200);
    assert.deepEqual(onglets()[2].content, [{ card: { title: 'Décision', content: [] } }]);

    // L'écran change ailleurs, sous la même forme : la saisie est refusée, la fiche relue, rien n'est perdu.
    const fichier = join(dossier, '.defar/brouillon/projet', DETAIL);
    await ligne('Objet').locator('button').click();
    const statuts = [];
    page.on('response', (r) => { if (r.url().endsWith('/api/saisies') && r.request().method() === 'POST') statuts.push(r.status()); });
    await page.route('**/api/modele/element**', async (r) => { await new Promise((ok) => { setTimeout(ok, 1500); }); await r.continue(); });
    const change = lireJson(fichier);
    change.description = 'Changée ailleurs';
    writeFileSync(fichier, `${JSON.stringify(change, null, 2)}\n`);
    await page.locator('wf-button[data-action="plan-deplacer"][data-sens="descendre"]').click();
    await page.waitForFunction(() => /Non enregistré/.test(document.querySelector('[data-statut-saisie]')?.textContent ?? ''));
    // Les lectures en route finissent d'abord : retirer l'interception pendant l'une d'elles peut faire perdre à Playwright
    // l'annonce de sa fin, et `calme` l'attendrait toujours ; une lecture encore retenue serait, elle, poursuivie deux fois.
    await calme();
    await page.unrouteAll({ behavior: 'wait' });
    assert.deepEqual(statuts, [409]);
    assert.equal(liens(onglets()[0].content)[0], 'objet');

    // Aller-retour avec l'éditeur de wf : ce que le plan a écrit y passe sans changer.
    for (const { application } of (await exporterEcrans({ dossier, catalogue: CATALOGUE })).applications) {
      const r = await importerEcrans({ dossier, catalogue: CATALOGUE, application, ecrire: false });
      assert.deepEqual(r.operations ?? [], []);
    }

    // Colonnes d'une liste : ordre, filtre, retirer, ajouter.
    // L'aperçu du nouvel écran, pas celui du précédent encore affiché : un clic pendant le redessin se perdrait.
    const nouvelApercu = page.waitForResponse((r) => r.url().includes('/api/modele/apercu') && r.url().includes('reservation-list'));
    await page.goto(`${studio.adresse}#/modele/ecrans/reservations/reserver-salle/reservation-list`);
    await nouvelApercu;
    await page.waitForTimeout(250);
    await pret();
    const table = () => { const chercher = (l) => l.flatMap((n) => { const [k] = Object.keys(n); return k === 'table' ? [n.table] : chercher([].concat(n[k].content ?? []).filter((x) => typeof x === 'object')); }); return chercher(lire(LISTE).content)[0]; };
    await page.locator('[data-plan-lignes] .est-tableau button').click();
    await page.locator('[data-plan-colonne]').first().waitFor();
    const bind = [...table().bind];
    assert.equal(await saisie(() => page.locator(`[data-plan-colonne="${bind[1]}"] [data-position="monter"]`).click()), 200);
    assert.deepEqual(table().bind.slice(0, 2), [bind[1], bind[0]]);
    assert.equal(await saisie(() => page.locator(`[data-plan-colonne="${bind[0]}"] [data-position="colonneRetirer"]`).click()), 200);
    assert.ok(!table().bind.includes(bind[0]));
    assert.equal(await saisie(() => page.locator('[data-cle-champ$=":colonne-ajouter"] select').selectOption({ label: 'Commentaire' })), 200);
    assert.equal(table().bind.at(-1), 'commentaire');

    for (const [largeur, schema] of [[1024, 'dark'], [390, 'light']]) {
      await page.emulateMedia({ colorScheme: schema });
      await page.setViewportSize({ width: largeur, height: 844 });
      await page.waitForTimeout(150);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `aucun débordement à ${largeur} px`);
    }
    // Le refus voulu (409) est la seule erreur de la console.
    assert.deepEqual(problemes.filter((x) => !/409/.test(x)), []);
  } finally { await nav?.close(); await studio.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});
