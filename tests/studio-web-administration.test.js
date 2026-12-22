// Studio Web : page « Administration » (docs/design/maquettes/UX-E/). Côté serveur, puis un parcours dans un navigateur.
// Personnes et projets fictifs ; le service d'IA n'est jamais appelé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { creerComptes } from '../src/studio-web/comptes.js';
import { phraseDeLActe } from '../src/studio-web/pages-administration.js';
import { ouvrirBanc } from './studio-web/banc.js';

const NOMS = { awa: 'Awa Exemple', moussa: 'Moussa Exemple', fatou: 'Fatou Exemple' };
const IA = { cle: 'sans-objet', modele: 'claude-opus-5-5', plafondMois: 20, plafondProjet: 20, fournisseur: 'http://127.0.0.1:9' };
const A = '/administration';
const S = '/studio/projets/gestion-des-salles';

async function preparer(options = {}) {
  const banc = await ouvrirBanc({ ia: IA, ...options });
  for (const [n, nom] of Object.entries(NOMS)) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom });
  await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable' }, 'Gestion des salles');
  return banc;
}
/** Geste de la page, et la page où il mène. */
const geste = async (n, onglet, champs) => { const r = await n.envoyer(`${A}/${onglet}`, champs); return r.status === 303 ? { ...await n.aller(r.entetes.get('location')), renvoi: r.entetes.get('location') } : r; };
const actes = (banc) => banc.registre.lireJournal().actes;

test('la page est réservée à l\'administrateur, et ses formulaires au studio', async () => {
  const banc = await preparer();
  try {
    const [oumar, moussa] = [await banc.connecter('oumar'), await banc.connecter('moussa')];
    assert.equal((await moussa.aller(`${A}/personnes`)).status, 404);
    assert.equal((await moussa.envoyer(`${A}/limites`, { geste: 'enregistrer' })).status, 404);
    assert.ok(!(await moussa.aller('/')).texte.includes('/administration'));
    assert.ok((await oumar.aller('/')).texte.includes('href="/administration/personnes"'));
    assert.equal((await oumar.aller(A)).entetes.get('location'), '/administration/personnes');
    for (const x of ['personnes', 'projets', 'limites', 'assistant', 'journal']) assert.equal((await oumar.aller(`${A}/${x}`)).status, 200, x);
    for (const x of ['inconnu', 'personnes/x', '__proto__']) assert.equal((await oumar.aller(`${A}/${x}`)).status, 404, x);
    assert.equal((await oumar.envoyer(`${A}/projets`, { geste: 'archiver', projet: 'gestion-des-salles' }, { origin: 'https://ailleurs.exemple' })).status, 403);
    assert.equal((await oumar.envoyer(`${A}/projets`, { geste: 'constructor' })).status, 404);
    const anonyme = await banc.navigateur().aller(`${A}/personnes`);
    assert.equal(anonyme.status, 302);
    // Il voit le projet, pas ce qu'il contient.
    assert.equal((await oumar.aller('/p/gestion-des-salles/')).status, 404);
  } finally { await banc.fermer(); }
});

test('personnes : un lien montré une fois ; retirer la seule responsable demande un remplaçant', async () => {
  const banc = await preparer({ comptes: true });
  try {
    const admin = await entrer(banc, 'oumar');
    const M = await entrer(banc, 'moussa');

    let r = await geste(admin, 'personnes', { geste: 'admettre', nom: 'Khady Exemple', identifiant: '' });
    assert.equal(r.status, 400);
    assert.match(r.texte, /Écrivez le nom et l&#39;identifiant/);
    assert.match(r.texte, /value="Khady Exemple"/);
    r = await geste(admin, 'personnes', { geste: 'admettre', nom: 'Khady Exemple', identifiant: 'khady@exemple.test' });
    const jeton = /invitation\?jeton=([\w-]+)/.exec(r.texte)?.[1];
    assert.ok(jeton);
    assert.match(r.texte, /Un responsable doit encore ajouter/);
    r = await admin.aller(`${A}/personnes`);
    assert.ok(!r.texte.includes(jeton));
    assert.match(r.texte, /Jamais\. Lien valable jusqu/);
    r = await geste(admin, 'personnes', { geste: 'admettre', nom: 'Khady', identifiant: 'KHADY@exemple.test' });
    assert.match(r.texte, /déjà admis\. Pour un mot de passe oublié/);
    r = await geste(admin, 'personnes', { geste: 'lien', personne: banc.idDe('moussa') });
    assert.match(r.texte, /Nouveau lien pour Moussa Exemple/);
    assert.match(r.texte, /mot de passe actuel reste valable/);

    // Moussa est seul responsable : pas de retrait sans remplaçant, et ce n'est jamais l'administrateur qui agit.
    const moussaId = banc.idDe('moussa');
    r = await admin.aller(`${A}/personnes?retirer=${moussaId}`);
    assert.match(r.texte, /Nouveau responsable de Gestion des salles/);
    assert.ok(!new RegExp(`<option value="(${moussaId}|${banc.idDe('oumar')})"`).test(r.texte));
    r = await geste(admin, 'personnes', { geste: 'retirer', personne: moussaId });
    assert.equal(r.status, 409);
    for (const x of ['oumar', 'moussa']) assert.equal((await geste(admin, 'personnes', { geste: 'retirer', personne: moussaId, 'remplacant-gestion-des-salles': banc.idDe(x) })).status, 422, x);
    assert.equal((await M.appeler('GET', '/studio/moi')).status, 200);
    r = await geste(admin, 'personnes', { geste: 'retirer', personne: moussaId, 'remplacant-gestion-des-salles': banc.idDe('fatou') });
    assert.match(r.texte, /Moussa Exemple n&#39;a plus accès au studio/);
    assert.equal((await M.appeler('GET', '/studio/moi')).status, 401);
    assert.equal(banc.registre.droit('gestion-des-salles', banc.idDe('fatou')), 'responsable');
    assert.equal(banc.registre.droit('gestion-des-salles', moussaId), null);
    // On ne se retire pas soi-même.
    assert.equal((await geste(admin, 'personnes', { geste: 'retirer', personne: banc.idDe('oumar') })).status, 404);
  } finally { await banc.fermer(); }
});

/** Connexion par les comptes du studio. */
async function entrer(banc, nom) {
  const n = banc.navigateur();
  const jeton = creerComptes(banc.config).inviter(banc.idDe(nom)).secret;
  const r = await n.envoyer('/invitation', { jeton, motDePasse: 'trois baobabs au bord', confirmation: 'trois baobabs au bord' });
  assert.equal(r.status, 303);
  return n;
}

test('projets : archivé, il se lit et s\'exporte, plus rien ne l\'écrit ; rouvert, tout reprend', async () => {
  const banc = await preparer();
  try {
    const [oumar, moussa, awa] = [await banc.connecter('oumar'), await banc.connecter('moussa'), await banc.connecter('awa')];
    assert.equal((await awa.appeler('POST', '/p/gestion-des-salles/api/brouillon/ouvrir', { nom: 'Essai' })).status, 200);
    assert.ok((await awa.appeler('GET', S)).corps.main);
    let r = await oumar.aller(`${A}/projets?archiver=gestion-des-salles`);
    assert.match(r.texte, /Archiver Gestion des salles \?/);
    assert.match(r.texte, /0,\d Mo/);
    r = await geste(oumar, 'projets', { geste: 'archiver', projet: 'gestion-des-salles' });
    assert.match(r.texte, /Gestion des salles est archivé/);

    const vu = (await moussa.appeler('GET', S)).corps;
    assert.deepEqual([vu.archive, vu.droit, vu.main, vu.assistant], [true, 'lecteur', null, false]);
    assert.equal((await moussa.appeler('GET', '/p/gestion-des-salles/api/brouillon')).corps.ouvert.nom, 'Essai');
    assert.equal((await moussa.appeler('GET', `${S}/membres`)).corps.admissibles, undefined);
    const refus = [
      ['POST', `${S}/main`, { action: 'prendre' }], ['POST', `${S}/main`, { action: 'reprendre' }], ['POST', `${S}/reglages`, { autrePersonne: true }],
      ['POST', `${S}/membres`, { personne: banc.idDe('fatou'), droit: 'lecteur' }], ['DELETE', `${S}/membres/${banc.idDe('awa')}`], ['POST', `${S}/demande`, { phrase: 'x' }],
      ['POST', '/p/gestion-des-salles/api/brouillon/publier', { phrase: 'x' }], ['POST', '/p/gestion-des-salles/api/brouillon/abandonner', {}], ['POST', '/p/gestion-des-salles/api/saisies', {}],
    ];
    for (const [m, c, d] of refus) { const x = await moussa.appeler(m, c, d); assert.deepEqual([x.status, x.corps.code], [409, 'projet-archive'], `${m} ${c}`); }
    const accueil = (await moussa.aller('/')).texte;
    assert.match(accueil, /1 projet archivé/);
    assert.match(accueil, /Aucun projet pour l&#39;instant|Aucun projet pour l'instant/);

    r = await geste(oumar, 'projets', { geste: 'rouvrir', projet: 'gestion-des-salles' });
    assert.match(r.texte, /Gestion des salles est rouvert/);
    assert.equal((await moussa.appeler('GET', S)).corps.droit, 'responsable');
    assert.equal((await moussa.appeler('POST', `${S}/main`, { action: 'prendre' })).status, 200);
    assert.deepEqual(actes(banc).filter((a) => a.acte.startsWith('projet-')).map((a) => a.acte), ['projet-rouvert', 'projet-archive', 'projet-cree']);
    assert.equal((await geste(oumar, 'projets', { geste: 'archiver', projet: 'absent' })).status, 404);
  } finally { await banc.fermer(); }
});

test('limites : elles valent dès l\'enregistrement, et un nombre hors bornes est refusé avec sa raison', async () => {
  const banc = await preparer();
  try {
    const [oumar, moussa] = [await banc.connecter('oumar'), await banc.connecter('moussa')];
    const lim = { geste: 'enregistrer', projetsOuverts: '20', essais: '10', tailleProjet: '1', personnes: '4' };
    let r = await geste(oumar, 'limites', { ...lim, tailleProjet: '61' });
    assert.equal(r.status, 400);
    assert.match(r.texte, /Un nombre entier de 1 à 60 est attendu/);
    for (const v of ['', '1.5', '-1', 'dix']) assert.equal((await geste(oumar, 'limites', { ...lim, essais: v })).status, 400, v);
    r = await geste(oumar, 'limites', lim);
    assert.match(r.texte, /Elles valent dès maintenant/);

    // Personnes : quatre sont admises.
    r = await geste(oumar, 'personnes', { geste: 'admettre', nom: 'Khady', identifiant: 'khady@exemple.test' });
    assert.match(r.texte, /4 personnes au plus/);
    // Taille : un fichier de trop n'est pas ajouté, le modèle reste modifiable.
    writeFileSync(join(banc.registre.dossierDuProjet('gestion-des-salles'), 'modules', 'remplissage.txt'), Buffer.alloc(1024 * 1024));
    const depot = await moussa.appeler('POST', '/p/gestion-des-salles/api/ressources', {});
    assert.deepEqual([depot.status, depot.corps.code], [413, 'projet-trop-grand']);
    assert.equal((await moussa.appeler('POST', '/p/gestion-des-salles/api/brouillon/ouvrir', { nom: 'Suite' })).status, 200);
    const archive = await moussa.archive('POST', '/studio/projets/importer?libelle=Trop', Buffer.alloc(1024 * 1024 + 1));
    assert.equal(archive.status, 413);
    assert.match(archive.corps.erreur, /1 Mo/);
  } finally { await banc.fermer(); }
});

test('essais et projets ouverts : la limite réglée est appliquée aux processus', async () => {
  const banc = await preparer();
  try {
    await banc.installer('gestion-salles', { moussa: 'responsable' }, 'Second');
    const [awa, moussa] = [await banc.connecter('awa'), await banc.connecter('moussa')];
    banc.registre.definirLimites({ projetsOuverts: 2, essais: 1, tailleProjet: 50, personnes: 30 });
    const essayer = (n, p = 'gestion-des-salles') => n.appeler('POST', `/p/${p}/api/essayer`, {});
    assert.equal((await essayer(awa)).status, 200);
    assert.equal((await essayer(awa)).status, 200, 'le sien se relance');
    const plein = await essayer(moussa);
    assert.deepEqual([plein.status, plein.corps.code], [503, 'trop-d-essais-ouverts']);
    // Un essai sans requête depuis longtemps cède sa place.
    const o = banc.passerelle.processus.ouvert('gestion-des-salles');
    o.essais.get(banc.idDe('awa')).vu -= 11 * 60 * 1000;
    assert.equal((await essayer(moussa)).status, 200);
    assert.deepEqual([...o.essais.keys()], [banc.idDe('moussa')]);
    // Deux projets ouverts, puis un seul permis.
    assert.equal((await moussa.appeler('GET', '/p/second/api/projet')).status, 200);
    banc.registre.definirLimites({ projetsOuverts: 1, essais: 1, tailleProjet: 50, personnes: 30 });
    const troisieme = await banc.installer('gestion-salles', { moussa: 'responsable' }, 'Troisième');
    assert.equal((await moussa.appeler('GET', `/p/${troisieme}/api/projet`)).status, 200);
    assert.deepEqual(['gestion-des-salles', 'second', troisieme].map((p) => Boolean(banc.passerelle.processus.ouvert(p))), [false, false, true]);
  } finally { await banc.fermer(); }
});

test('assistant : retiré, il n\'est offert à personne ; le plafond ne peut que baisser', async () => {
  const banc = await preparer();
  try {
    const [oumar, moussa] = [await banc.connecter('oumar'), await banc.connecter('moussa')];
    await moussa.appeler('POST', `${S}/membres`, { personne: banc.idDe('awa'), assistant: true });
    await moussa.appeler('POST', `${S}/membres`, { personne: banc.idDe('moussa'), assistant: true });
    const page = await oumar.aller(`${A}/assistant`);
    assert.match(page.texte, /0,00 USD<\/span>.*sur 20,00 USD/s);
    assert.match(page.texte, /data-titre="Personnes autorisées">2</);
    for (const v of ['25', '-1', '', 'dix']) assert.equal((await geste(oumar, 'assistant', { geste: 'plafond', plafond: v })).status, 400, v);
    await geste(oumar, 'assistant', { geste: 'plafond', plafond: '5,5' });
    assert.equal((await oumar.appeler('GET', '/studio/assistant')).corps.plafondMois, 5.5);
    await geste(oumar, 'assistant', { geste: 'plafond', plafond: '0' });
    assert.equal((await moussa.appeler('GET', S)).corps.assistant, true, 'autorisé, mais arrêté par le plafond');

    const r = await geste(oumar, 'assistant', { geste: 'autoriser' });
    assert.match(r.texte, /disparu de tous les projets/);
    assert.equal((await moussa.appeler('GET', S)).corps.assistant, false);
    assert.equal((await moussa.appeler('GET', `${S}/membres`)).corps.assistantActif, false);
    assert.equal((await moussa.appeler('POST', '/p/gestion-des-salles/api/conversation', { message: 'x' })).corps.code, 'assistant-eteint');
    await geste(oumar, 'assistant', { geste: 'autoriser', autorise: '1' });
    assert.equal((await moussa.appeler('GET', S)).corps.assistant, true);
  } finally { await banc.fermer(); }
  const sans = await preparer({ ia: null });
  try { assert.match((await (await sans.connecter('oumar')).aller(`${A}/assistant`)).texte, /il lui faut une clé/); } finally { await sans.fermer(); }
});

test('journal : des actes en mots, le numéro d\'une version sans sa phrase, par pages', async () => {
  const banc = await preparer();
  try {
    const [oumar, moussa] = [await banc.connecter('oumar'), await banc.connecter('moussa')];
    await moussa.appeler('GET', `${S}/versions`);
    await moussa.appeler('POST', '/p/gestion-des-salles/api/saisies', {});
    await moussa.appeler('POST', '/p/gestion-des-salles/api/brouillon/ouvrir', { nom: 'Mot secret du brouillon' });
    assert.equal((await moussa.appeler('POST', '/p/gestion-des-salles/api/brouillon/publier', { phrase: 'Phrase secrète' })).status, 200);
    let r = await oumar.aller(`${A}/journal`);
    assert.match(r.texte, /A publié (la version \d+|une version)/);
    assert.match(r.texte, /A donné le droit Concepteur à Awa Exemple/);
    assert.ok(!/secr/.test(r.texte));
    // Tout acte écrit par le code a sa phrase.
    const source = ['registre', 'passerelle', 'publications'].map((f) => readFileSync(new URL(`../src/studio-web/${f}.js`, import.meta.url), 'utf8')).join('\n');
    const connus = [...source.matchAll(/journaliser\(([^,]+?),? ?[{)]/g)].flatMap((m) => [...m[1].matchAll(/'([a-z-]+)'/g)].map((x) => x[1]));
    assert.ok(connus.length > 20);
    for (const acte of connus) assert.notEqual(phraseDeLActe({ acte, montant: 1, droit: 'lecteur' }, {}), acte === 'connexion' ? '' : acte, acte);
    // Par pages, une ligne coupée laissée de côté.
    appendFileSync(banc.registre.journalFichier, `${Array.from({ length: 120 }, (_, i) => JSON.stringify({ date: '2026-12-01T10:00:00Z', acte: 'export', numero: i + 1, projet: 'gestion-des-salles' })).join('\n')}\n{"date":"2026`);
    r = await oumar.aller(`${A}/journal`);
    assert.match(r.texte, /la version 120</);
    assert.ok(!r.texte.includes('la version 20<'));
    r = await oumar.aller(/href="(\/administration\/journal\?avant=\d+)"/.exec(r.texte)[1]);
    assert.match(r.texte, /la version 20</);
    assert.ok(!r.texte.includes('la version 21<'));
  } finally { await banc.fermer(); }
});

const exige = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const wf = process.env.DEFAR_WF;
let chromium = null;
try { ({ chromium } = (await import('playwright')).default); } catch { /* absent en local */ }

test('dans deux navigateurs : admettre, copier le lien, archiver un projet ouvert ailleurs, couper l\'assistant', { skip: !exige && (!wf || !chromium) && 'wf ou Playwright absent' }, async () => {
  assert.ok(wf && chromium, 'wf et Playwright sont exigés');
  const banc = await preparer({ wf, comptes: true });
  banc.registre.definirMembre('gestion-des-salles', { personne: banc.idDe('moussa'), assistant: true });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    const [o, m] = await Promise.all(['oumar', 'moussa'].map(async (nom) => {
      const contexte = await navigateur.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
      const page = await contexte.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', (e) => erreurs.push(e.message));
      page.on('console', (e) => { if (e.type() === 'error' && /Content Security/.test(e.text())) erreurs.push(e.text()); });
      await page.goto(`${banc.config.adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(nom)).secret}`);
      for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
      await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
      return page;
    }));
    await m.goto(`${banc.config.adresse}/p/gestion-des-salles/`);
    await m.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
    await m.getByRole('link', { name: 'Assistant' }).first().waitFor();

    // On y vient par le menu du compte.
    await o.locator('.compte summary').click();
    await o.getByRole('link', { name: 'Administration du studio' }).click();
    await o.getByLabel('Prénom et nom').fill('Khady Exemple');
    await o.getByLabel('Identifiant').fill('khady@exemple.test');
    await o.getByRole('button', { name: 'Ajouter' }).click();
    await o.getByRole('heading', { name: 'Lien pour Khady Exemple' }).waitFor();
    assert.equal(await o.evaluate(() => document.activeElement.id), 'lien-titre');
    await o.getByRole('button', { name: 'Copier le lien' }).click();
    await o.getByRole('button', { name: 'Copié' }).waitFor();
    assert.equal(await o.evaluate(() => navigator.clipboard.readText()), await o.getByLabel('Lien à transmettre').inputValue());
    await o.getByRole('link', { name: 'J\'ai transmis le lien' }).click();
    assert.match(await o.getByRole('row', { name: /Oumar|oumar/ }).innerText(), /aujourd'hui à \d\d h \d\d/);

    // Échap annule, et rend le clavier au bouton de départ.
    await o.getByRole('link', { name: 'Retirer l\'accès d\'Awa Exemple' }).click();
    await o.getByRole('alertdialog').waitFor();
    await o.keyboard.press('Escape');
    await o.getByRole('alertdialog').waitFor({ state: 'detached' });
    await o.waitForFunction((id) => document.activeElement.id === id, `p-${banc.idDe('awa')}`);

    // Limites : le bouton ne s'offre qu'après un changement.
    await o.getByRole('link', { name: 'Limites' }).click();
    const enregistrer = o.getByRole('button', { name: 'Enregistrer les limites' });
    await o.waitForFunction(() => document.querySelector('main form button[type="submit"]')?.disabled); // le script de la page le ferme
    await o.getByLabel('Personnes admises').fill('25');
    await enregistrer.click();
    await o.getByText('Elles valent dès maintenant.').waitFor();
    assert.equal(await o.getByLabel('Personnes admises').inputValue(), '25');

    // L'assistant disparaît du projet ouvert chez Moussa, sans rechargement ; puis le projet est archivé.
    await o.getByRole('link', { name: 'Assistant' }).click();
    await o.getByLabel('Autoriser l\'assistant dans ce studio').uncheck();
    await o.getByText('L\'assistant n\'apparaît nulle part.').waitFor();
    await m.waitForFunction(() => ![...document.querySelectorAll('nav a')].some((a) => a.textContent.trim() === 'Assistant'));
    await o.getByRole('link', { name: 'Projets', exact: true }).click();
    await o.getByRole('link', { name: 'Archiver Gestion des salles' }).click();
    await o.getByRole('button', { name: 'Archiver le projet' }).click();
    await o.getByText('Gestion des salles est archivé.').waitFor();
    await m.getByRole('heading', { name: 'Ce projet est archivé' }).waitFor();
    await m.goto(`${banc.config.adresse}/p/gestion-des-salles/#/membres`);
    await m.getByText('ses membres ne changent plus').waitFor();
    assert.equal(await m.locator('.studio-membres select').count(), 0);
    await o.getByRole('button', { name: 'Rouvrir Gestion des salles' }).click();
    await m.locator('.studio-membres select').first().waitFor();
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
