// Studio, relecture de l'étape 5 du chantier 14 (docs/conception-studio-echelle.md, note « Relecture de l'étape 5 :
// corrections ») : chaque cas tient une remarque de la relecture, rouge avant la correction et vert après.
// Fiches et recherche calculées sans navigateur ; parcours dans Chromium sur des copies temporaires des projets
// d'exemple (le studio écrit sous <projet>/.defar ; les exemples ne changent pas).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { ficheElement } from '../src/studio/fiches.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { chercher, elementsDuModele } from '../src/studio/index-modele.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { creerVeille } from '../src/studio/flux.js';
import { empreinteEspace } from '../src/assistant/propositions.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-navigation-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple, nom = exemple) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const espaces = new Map();
const espace = (p) => {
  if (!espaces.has(p)) espaces.set(p, ouvrirEspace(join(racine, 'examples', p), { catalogue: CATALOGUE }));
  return espaces.get(p);
};
const fiche = (p, element) => ficheElement(espace(p), element, { index: indexDesUtilisations(espace(p)) });
const recherche = (p, q, options) => chercher(espace(p), elementsDuModele(espace(p)), q, options);

describe('relecture de l\'étape 5 : fiches et recherche', () => {
  test('R6 : la fiche d\'un cycle dit par quels boutons de transition un écran l\'utilise', () => {
    const f = fiche('guichet-epreuve', { sorte: 'cycle', module: 'acces', fonctionnalite: 'niveau-acces', nom: 'workflow' });
    const ecran = f.utilisePar.find((l) => l.sorte === 'ecran' && l.nom === 'niveau-acces-detail');
    assert.ok(ecran, 'l\'écran niveau-acces-detail utilise le cycle');
    assert.deepEqual(ecran.transitions.map((t) => t.nom), ['soumettre', 'annuler', 'valider', 'refuser', 'prendre-en-charge', 'traiter', 'rejeter']);
  });

  test('R7 : « demande » trouve aussi des écrans, des cycles, des rôles et des règles, six par sorte au plus ; les membres en dernier', () => {
    const r = recherche('guichet-epreuve', 'demande');
    const sortes = r.groupes.map((g) => g.sorte);
    for (const s of ['entite', 'ecran', 'cycle', 'role', 'regle']) assert.ok(sortes.includes(s), `sorte ${s} attendue parmi ${sortes}`);
    assert.equal(sortes.at(-1), 'membre');
    assert.ok(r.groupes.every((g) => g.montres <= 6 && g.montres === r.resultats.filter((x) => x.sorte === g.sorte).length));
    assert.ok(r.groupes.some((g) => g.nombre > g.montres), 'des sortes tronquées : « et N autres »');
    assert.equal(r.total, r.groupes.reduce((n, g) => n + g.nombre, 0));
    const ecrans = recherche('guichet-epreuve', 'demande', { sorte: 'ecran' });
    assert.deepEqual(ecrans.groupes.map((g) => g.sorte), ['ecran']);
    assert.ok(ecrans.resultats.length > 6, 'restreinte à une sorte, la recherche en montre plus de six');
  });

  test('R11 (garde) : « fiche agent » range d\'abord l\'entité dont le libellé est exact', () => {
    const r = recherche('guichet-epreuve', 'fiche agent');
    assert.equal(r.resultats[0].sorte, 'entite');
    assert.equal(r.resultats[0].nom, 'FicheAgent');
    assert.equal(recherche('guichet-epreuve', 'fiche').groupes[0].sorte, 'entite');
  });

  test('un accès et une ouverture (matrices des droits) ont une adresse, aller et retour', () => {
    for (const [e, adresse] of [
      [{ sorte: 'acces', module: 'acces', role: 'demandeur-nord', nom: 'DemandeAcces' }, '#/modele/droits/acces/demandeur-nord?objet=DemandeAcces'],
      [{ sorte: 'ouverture', role: 'agent', module: 'acces', nom: 'demander-acces' }, '#/modele/droits/@application/agent?ouvre=acces%3Ademander-acces'],
    ]) {
      assert.equal(adresseDe(e), adresse);
      assert.deepEqual(elementDeLAdresse(adresse), e);
    }
  });

  test('un événement a une adresse, aller et retour', () => {
    const e = { sorte: 'evenement', module: 'fournitures', nom: 'DemandeCommandee' };
    assert.equal(adresseDe(e), '#/modele/automatismes/fournitures/@evenement/DemandeCommandee');
    assert.deepEqual(elementDeLAdresse(adresseDe(e)), e);
  });

  test('R10 : une règle et une fonctionnalité ont une adresse, aller et retour', () => {
    const r = recherche('epreuve-cloisonnement', 'Vue du chef');
    assert.equal(r.resultats[0].sorte, 'regle');
    assert.equal(r.resultats[0].adresse, '#/modele/regles/acces/demander-acces/vueDuChefSecurite');
    assert.deepEqual(elementDeLAdresse(r.resultats[0].adresse), { sorte: 'regle', module: 'acces', fonctionnalite: 'demander-acces', nom: 'vueDuChefSecurite' });
    assert.equal(adresseDe({ sorte: 'fonctionnalite', module: 'acces', nom: 'demander-acces' }), '#/modele/regles/acces/demander-acces');
    const f = fiche('conges', { sorte: 'role', module: 'conges', nom: 'demandeur' });
    const demande = f.entites.find((x) => x.entite === 'DemandeConge');
    assert.deepEqual(demande.filtreRegle && { module: demande.filtreRegle.module, fonctionnalite: demande.filtreRegle.fonctionnalite, nom: demande.filtreRegle.nom },
      { module: 'conges', fonctionnalite: 'saisir-demandes', nom: 'mesDemandes' });
  });
});

describe('relecture de l\'étape 5 : fichier JSON illisible', () => {
  test('R8 : le studio s\'ouvre sur un fichier illisible ; anomalie en français, fiche en 409, retour quand il est réparé', async () => {
    const d = copie('gestion-salles', 'illisible-api');
    const chemin = join(d, 'modules/reservations/domain.json');
    const texte = readFileSync(chemin, 'utf8');
    writeFileSync(chemin, texte.slice(0, 200));
    const studio = await demarrerStudio(d, { catalogue: CATALOGUE, moteur: 'simule' });
    const appeler = async (c) => { const r = await fetch(studio.base + c, { headers: { 'x-defar-jeton': studio.jeton } }); return { status: r.status, corps: await r.json().catch(() => null) }; };
    try {
      const p = await appeler('/api/projet');
      assert.equal(p.status, 200);
      const anomalies = JSON.stringify((await appeler('/api/anomalies')).corps);
      assert.match(anomalies, /JSON illisible \(ligne \d+, colonne \d+\)/);
      assert.doesNotMatch(anomalies, /Unexpected|SyntaxError/);
      const f = await appeler('/api/modele/element?sorte=entite&module=reservations&nom=Salle');
      assert.equal(f.status, 409);
      assert.match(f.corps.erreur, /domain\.json.*illisible/);
    } finally { await studio.fermer(); }
  });
});

describe('relecture de l\'étape 5 : veille du flux', () => {
  test('R8 : un état passager lu par une page (fichier illisible le temps d\'une écriture) est suivi d\'un événement quand il cesse', async () => {
    const d = copie('gestion-salles', 'veille-passager');
    const chemin = join(d, 'modules/reservations/domain.json');
    const texte = readFileSync(chemin, 'utf8');
    const publies = [];
    const veille = creerVeille(d, { catalogue: CATALOGUE, publier: (type, donnees) => publies.push([type, donnees]), delai: 50 });
    veille.demarrer();
    try {
      await new Promise((ok) => setTimeout(ok, 400));
      publies.length = 0;
      // La page lit le fichier à moitié écrit ; l'écriture s'achève avant que la veille ne compare.
      writeFileSync(chemin, texte.slice(0, 200));
      const lu = ouvrirEspace(d, { catalogue: CATALOGUE, tolerant: true });
      assert.equal(lu.illisibles.size, 1);
      veille.vu(empreinteEspace(lu), lu);
      writeFileSync(chemin, texte);
      await new Promise((ok) => setTimeout(ok, 600));
      const projet = publies.filter(([t]) => t === 'projet');
      assert.equal(projet.length, 1, JSON.stringify(publies));
      assert.deepEqual(projet[0][1].fichiers, ['modules/reservations/domain.json']);
    } finally { veille.arreter(); }
  });
});

describe('relecture de l\'étape 5 : navigateur', { skip: raison }, () => {
  let nav;
  before(async () => { if (avecNavigateur) nav = await playwright.chromium.launch(); });
  after(async () => { await nav?.close(); });
  const page = async (studio, adresse, viewport = { width: 1360, height: 900 }) => {
    const p = await nav.newPage({ viewport });
    const problemes = [];
    p.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    p.on('pageerror', (e) => problemes.push(e.message));
    await p.goto(`${studio.adresse}${adresse}`);
    return { p, problemes };
  };
  const ouvrir = (dossier) => demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', wf: WF });
  const chercherDansLaBarre = async (p, q) => {
    await p.locator('wf-input[data-recherche] input').fill(q);
    await p.waitForFunction((x) => document.querySelector('[data-recherche-statut]')?.textContent.includes(`« ${x} »`), q);
  };

  describe('guichet-epreuve', () => {
    let studio;
    before(async () => { if (avecNavigateur) studio = await ouvrir(copie('guichet-epreuve', 'nav-guichet')); });
    after(async () => { await studio?.fermer(); });

    test('R1 : à 800 px, le titre de la fiche ouverte depuis la colonne n\'est pas sous l\'en-tête collant', async () => {
      const { p, problemes } = await page(studio, '#/modele/objets', { width: 800, height: 900 });
      const lignes = p.locator('[data-colonne="objets"] a[data-ligne-objet]');
      await lignes.first().waitFor();
      await p.evaluate(() => { for (const s of document.querySelectorAll('[data-colonne="objets"] wf-accordion[data-groupe] > details:not([open]) > summary')) s.click(); });
      const derniere = lignes.nth((await lignes.count()) - 1);
      const libelle = (await derniere.locator('strong').textContent()).trim();
      await derniere.scrollIntoViewIfNeeded();
      await derniere.click();
      await p.waitForFunction((l) => document.querySelector('[data-modele-detail] [data-titre-fiche]')?.textContent.includes(l), libelle);
      await p.waitForTimeout(400);
      const v = await p.evaluate(() => {
        const t = document.querySelector('[data-modele-detail] [data-titre-fiche]');
        const z = t.getBoundingClientRect();
        const dessus = document.elementFromPoint(z.left + Math.min(20, z.width / 2), z.top + z.height / 2);
        return { haut: z.top, bas: z.bottom, visible: t.contains(dessus) };
      });
      assert.ok(v.haut >= 0 && v.bas <= 900, `titre dans la fenêtre (${v.haut})`);
      assert.ok(v.visible, 'le titre n\'est recouvert par rien (en-tête collant)');
      assert.deepEqual(problemes, []);
      await p.close();
    });

    test('R3 et R12 : le compte de « Objets gérés » est celui du menu et des lignes du projet ; le catalogue est dit à part', async () => {
      const { p, problemes } = await page(studio, '#/modele/objets');
      await p.locator('[data-colonne="objets"] a[data-ligne-objet]').first().waitFor();
      const compte = (await p.locator('[data-colonne="objets"] .studio-revue-entete .studio-petit').textContent()).trim();
      const menu = (await p.locator('.wf-sidebar-link', { hasText: 'Objets gérés' }).locator('.wf-sidebar-badge').textContent()).trim();
      const locales = await p.locator('[data-colonne="objets"] a[data-ligne-objet]').evaluateAll((x) => x.filter((a) => !a.closest('[data-groupe-catalogue]')).length);
      assert.equal(Number(compte.match(/^(\d+) objets gérés/)?.[1]), locales, compte);
      assert.equal(Number(menu), locales);
      assert.match(compte, / · \d+ du catalogue en lecture/);
      assert.deepEqual(problemes, []);
      await p.close();
    });

    test('R6 : la fiche de la transition « soumettre » dit l\'écran qui porte son bouton', async () => {
      const { p, problemes } = await page(studio, '#/modele/cycles/acces/niveau-acces/workflow/soumettre');
      await p.locator('[data-utilise-transition]').waitFor();
      assert.match(await p.locator('[data-utilise-transition]').textContent(), /Demande de niveau d'accès/);
      assert.deepEqual(problemes, []);
      await p.close();
    });

    test('R7 et R11 : « demande » montre écrans et cycles et « et N autres » ; Entrée sur « fiche » ouvre le premier résultat affiché, l\'entité', async () => {
      const { p, problemes } = await page(studio, '#/');
      await p.locator('wf-input[data-recherche] input').waitFor();
      // R14 : un cycle se situe par sa fonctionnalité, pas par son nom technique « workflow ».
      await chercherDansLaBarre(p, 'Circuit d\'une demande de niveau');
      assert.doesNotMatch(await p.locator('[data-recherche-groupe="cycle"]').textContent(), /workflow/);
      await chercherDansLaBarre(p, 'demande');
      for (const s of ['ecran', 'cycle']) assert.ok(await p.locator(`[data-recherche-groupe="${s}"] a[data-resultat]`).count() >= 1, s);
      const autres = p.locator('[data-recherche-groupe="ecran"] button[data-recherche-sorte="ecran"]');
      assert.match(await autres.textContent(), /^et \d+ autres : les voir$/);
      await autres.click();
      await p.waitForFunction(() => document.querySelectorAll('[data-recherche-groupe="ecran"] a[data-resultat]').length > 6);
      assert.equal(await p.locator('[data-recherche-groupe]').count(), 1);
      assert.equal(await p.locator('button[data-recherche-sorte=""]').count(), 1);
      // « fiche » est le nom exact de 13 champs « Fiche du demandeur » : Entrée ouvrait le premier d'entre eux,
      // alors que la liste montrait d'abord l'entité « Fiche agent ».
      await chercherDansLaBarre(p, 'fiche');
      const premier = await p.locator('[data-recherche-resultats] a[data-resultat]').first().getAttribute('href');
      assert.equal(premier, '#/modele/objets/guichet/FicheAgent');
      await p.locator('wf-input[data-recherche] input').press('Enter');
      await p.waitForFunction(() => location.hash === '#/modele/objets/guichet/FicheAgent');
      assert.deepEqual(problemes, []);
      await p.close();
    });

    test('R9 : un résumé de « Utilisé par » garde le focus quand l\'écriture change la fiche ouverte (FicheAgent)', async () => {
      const chemin = join(temporaire, 'nav-guichet', 'modules/guichet/domain.json');
      const texte = readFileSync(chemin, 'utf8');
      const { p, problemes } = await page(studio, '#/modele/objets/guichet/FicheAgent');
      try {
        const resume = p.locator('[data-modele-detail] summary', { hasText: /autres/ }).first();
        await resume.waitFor();
        await resume.click();
        const texteResume = (await resume.textContent()).trim();
        await resume.focus();
        const doc = JSON.parse(texte);
        doc.entities.FicheAgent.label.singular = 'Fiche agent revue';
        writeFileSync(chemin, `${JSON.stringify(doc, null, 2)}\n`);
        await p.locator('[data-modele-detail] [data-titre-fiche]', { hasText: 'Fiche agent revue' }).waitFor({ timeout: 30000 });
        await p.waitForTimeout(300);
        assert.deepEqual(await p.evaluate(() => [document.activeElement?.localName, document.activeElement?.textContent.trim()]), ['summary', texteResume]);
        assert.equal(await p.locator('[data-modele-detail] summary', { hasText: texteResume }).first().evaluate((x) => x.parentElement.open), true, 'le résumé reste déplié');
        assert.deepEqual(problemes, []);
      } finally {
        writeFileSync(chemin, texte);
        await p.close();
      }
    });

    test('R15 : à 390 px, la matrice des rôles applicatifs borne sa première colonne et la page ne défile pas en largeur', async () => {
      const { p, problemes } = await page(studio, '#/modele/droits', { width: 390, height: 844 });
      await p.locator('[data-matrice-application-table]').waitFor();
      const m = await p.evaluate(() => ({
        premiere: document.querySelector('[data-matrice-application-table] tbody th, [data-matrice-application-table] tbody td').getBoundingClientRect().width,
        debordement: document.documentElement.scrollWidth - innerWidth,
      }));
      assert.ok(m.premiere <= 0.34 * 390 + 2, `première colonne de ${m.premiere} px`);
      assert.equal(m.debordement, 0);
      assert.deepEqual(problemes, []);
      await p.close();
    });
  });

  test('R9 : le focus reste sur la ligne de la colonne après un redessin poussé', async () => {
    const d = copie('gestion-salles', 'nav-focus');
    const studio = await ouvrir(d);
    try {
      const { p, problemes } = await page(studio, '#/modele/objets/reservations');
      const ligne = p.locator('[data-colonne="objets"] a[data-ligne-objet][href="#/modele/objets/reservations/Salle"]');
      await ligne.waitFor();
      await ligne.focus();
      const chemin = join(d, 'modules/reservations/domain.json');
      const doc = JSON.parse(readFileSync(chemin, 'utf8'));
      doc.entities.Reservation.label.singular = 'Réservation de salle';
      writeFileSync(chemin, `${JSON.stringify(doc, null, 2)}\n`);
      await p.waitForFunction(() => document.body.innerText.includes('Réservation de salle'), null, { timeout: 30000 });
      await p.waitForTimeout(300);
      assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('href')), '#/modele/objets/reservations/Salle');
      await p.goto(`${studio.adresse}#/modele/objets/reservations/Salle`);
      await p.locator('[data-modele-detail] [data-titre-fiche]').waitFor();
      // R10 et R14 sur la même fiche : les règles de « Utilisé par » sont des liens ; plus de « par dépendance ».
      await p.locator('[data-modele-detail] a[href^="#/modele/regles/reservations/"]').first().waitFor({ state: 'attached' });
      assert.doesNotMatch(await p.locator('[data-modele-detail]').textContent(), /par dépendance/);
      assert.deepEqual(problemes, []);
      await p.close();
    } finally { await studio.fermer(); }
  });

  test('R8 : un fichier rendu illisible puis réparé, sans recharger la page', async () => {
    const d = copie('gestion-salles', 'nav-illisible');
    const studio = await ouvrir(d);
    try {
      const { p } = await page(studio, '#/modele/objets/reservations/Salle');
      await p.locator('[data-modele-detail] [data-titre-fiche]').waitFor();
      const chemin = join(d, 'modules/reservations/domain.json');
      const texte = readFileSync(chemin, 'utf8');
      writeFileSync(chemin, texte.slice(0, 200));
      await p.locator('[data-fiche-illisible]').waitFor({ timeout: 30000 });
      assert.match(await p.locator('[data-fiche-illisible]').textContent(), /domain\.json.*illisible/);
      writeFileSync(chemin, texte);
      await p.locator('[data-modele-detail] [data-titre-fiche]').waitFor({ timeout: 30000 });
      assert.equal(await p.locator('[data-fiche-illisible]').count(), 0);
      assert.equal(await p.locator('[data-studio-indisponible]').count(), 0);
      await p.close();
    } finally { await studio.fermer(); }
  });

  test('R10 : la règle d\'un filtre de rôle s\'ouvre depuis la fiche du rôle ; la règle trouvée par la recherche aussi', async () => {
    const studio = await ouvrir(copie('conges', 'nav-conges'));
    try {
      const { p, problemes } = await page(studio, '#/modele/droits/conges/demandeur');
      const lien = p.locator('[data-modele-role] a[href="#/modele/regles/conges/saisir-demandes/mesDemandes"]').first();
      await lien.waitFor();
      await lien.click();
      await p.locator('[data-modele-regle="conges:mesDemandes"]').waitFor();
      assert.match(await p.locator('[data-modele-regle]').textContent(), /Demander un congé|saisir-demandes|Saisir/i);
      assert.deepEqual(problemes, []);
      await p.close();
    } finally { await studio.fermer(); }
    const cloisonnement = await ouvrir(copie('epreuve-cloisonnement', 'nav-cloisonnement'));
    try {
      const { p, problemes } = await page(cloisonnement, '#/');
      await p.locator('wf-input[data-recherche] input').waitFor();
      await chercherDansLaBarre(p, 'Vue du chef');
      await p.locator('[data-recherche-groupe="regle"] a[data-resultat]').first().click();
      await p.locator('[data-modele-regle="acces:vueDuChefSecurite"]').waitFor();
      assert.match(await p.locator('[data-modele-regle]').textContent(), /Utilisé par/);
      // R13 : la structure d'un rôle réservé se dit par son libellé du jeu d'essai, la clé en infobulle.
      await p.goto(`${cloisonnement.adresse}#/modele/droits/acces`);
      const badge = p.locator('wf-badge[title="clé de la structure dans le modèle : SITE-NORD"]').first();
      await badge.waitFor();
      assert.match(await badge.textContent(), /« Site Nord »/);
      // « Voir en tant que » : « rattachement : … », sans accord ni clé technique.
      await p.goto(`${cloisonnement.adresse}#/modele/structures/SITE-NORD`);
      await p.locator('[data-personne]').first().waitFor();
      const personne = await p.locator('[data-personne]').first().textContent();
      assert.match(personne, /rattachement : /);
      assert.doesNotMatch(personne, /rattachée? à/);
      assert.deepEqual(problemes, []);
      await p.close();
    } finally { await cloisonnement.fermer(); }
  });

  test('R14 : sans organigramme, la vue « Structures » le dit en français, sans nom de fichier ni de bloc', async () => {
    const studio = await ouvrir(copie('gestion-salles', 'nav-structures'));
    try {
      const { p, problemes } = await page(studio, '#/modele/structures');
      await p.locator('[data-structures-indisponible]').waitFor();
      const texte = await p.locator('main').textContent();
      assert.match(texte, /organigramme/);
      assert.doesNotMatch(texte, /organization|module\.json|roles\.json|app\.json/);
      await p.goto(`${studio.adresse}#/modele/droits`);
      await p.locator('[data-matrice-application-table], [data-modele-detail]').first().waitFor();
      assert.doesNotMatch(await p.locator('main').textContent(), /roles\.json|app\.json/);
      // Un élément qui n'existe pas : le texte du client, pas le message brut du serveur.
      await p.goto(`${studio.adresse}#/modele/ecrans/reservations/gerer-salles/ecran-disparu`);
      await p.locator('[data-introuvable]').waitFor();
      const introuvable = await p.locator('[data-introuvable]').textContent();
      assert.match(introuvable, /n'existe pas dans le modèle actuel/);
      assert.doesNotMatch(introuvable, /l'élément ecran|« reservations »/);
      assert.deepEqual(problemes.filter((x) => !/status of 404/.test(x)), [], 'seule la réponse 404 de la fiche disparue');
      await p.close();
    } finally { await studio.fermer(); }
  });
});
