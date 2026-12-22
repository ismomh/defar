// Studio Web (docs/studio-web.md) : connexion par un fournisseur d'identité d'essai, projets et membres, main, brouillon
// avant toute écriture, essai sur son adresse, isolement des processus. Personnes et projets fictifs.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lireConfiguration } from '../src/studio-web/configuration.js';
import { creerMains } from '../src/studio-web/main.js';
import { environnementDUnProjet } from '../src/studio-web/processus.js';
import { nomTechnique } from '../src/studio-web/registre.js';
import { creerMagasin } from '../src/studio-web/sessions.js';
import { compte, ouvrirBanc, RACINE } from './studio-web/banc.js';

const P = '/p/gestion-salles';

describe('Studio Web : réglages et briques', () => {
  const env = { DEFAR_STUDIO_DONNEES: '/tmp/d', DEFAR_STUDIO_ADRESSE: 'https://studio.exemple', DEFAR_STUDIO_ADRESSE_ESSAI: 'https://essai-studio.exemple', DEFAR_STUDIO_OIDC_EMETTEUR: 'https://identite.exemple', DEFAR_STUDIO_OIDC_CLIENT: 'studio' };
  test('un réglage absent ou dangereux arrête le lancement', () => {
    assert.equal(lireConfiguration(env).adresse, 'https://studio.exemple');
    for (const k of Object.keys(env)) assert.throws(() => lireConfiguration({ ...env, [k]: '' }), new RegExp(k));
    assert.throws(() => lireConfiguration({ ...env, DEFAR_STUDIO_ADRESSE: 'http://studio.exemple' }), /https est obligatoire/);
    assert.throws(() => lireConfiguration({ ...env, DEFAR_STUDIO_ADRESSE_ESSAI: 'https://studio.exemple:8443' }), /nom différent/);
    assert.throws(() => lireConfiguration({ ...env, DEFAR_STUDIO_OIDC_EMETTEUR: 'http://identite.exemple' }), /https est obligatoire/);
  });
  test('une session dure un temps borné, avec ou sans activité, et un billet ne sert qu\'une fois', () => {
    let t = 0;
    const m = creerMagasin({ duree: 100, inactivite: 30, maintenant: () => t });
    const s = m.creer('a');
    for (t = 20; t < 100; t += 20) assert.equal(m.lire(s), 'a');
    t = 100;
    assert.equal(m.lire(s), null);
    const inactif = m.creer('b');
    t = 130;
    assert.equal(m.lire(inactif), null);
    const billet = m.creer('c');
    assert.equal(m.consommer(billet), 'c');
    assert.equal(m.consommer(billet), null);
  });
  test('la main se libère après un temps sans écriture', () => {
    let t = 0;
    const mains = creerMains({ limites: { mainInactive: 30 }, maintenant: () => t });
    mains.prendre('p', { id: 'a', nom: 'Awa' });
    t = 29;
    assert.throws(() => mains.prendre('p', { id: 'b', nom: 'Moussa' }), /Awa modifie ce projet/);
    t = 30;
    assert.equal(mains.prendre('p', { id: 'b', nom: 'Moussa' }), true);
  });
  test('le processus d\'un projet ne reçoit aucun réglage de la passerelle', () => {
    assert.deepEqual(environnementDUnProjet({ PATH: '/bin', DEFAR_STUDIO_OIDC_SECRET: 'x', ANTHROPIC_API_KEY: 'x', NODE_OPTIONS: '--x' }), { PATH: '/bin' });
  });
  test('nom technique d\'un projet', () => {
    assert.equal(nomTechnique('  Congés & Absences 2027 '), 'conges-absences-2027');
    assert.equal(nomTechnique('2027'), '');
  });
});

describe('Studio Web : connexion', () => {
  let banc;
  before(async () => { banc = await ouvrirBanc(); banc.admettre('awa'); });
  after(() => banc.fermer());

  test('une page demande la connexion, puis y revient ; l\'API répond 401', async () => {
    const n = banc.navigateur();
    const page = await n.aller('/p/gestion-salles/');
    assert.equal(page.status, 302);
    assert.equal(page.entetes.get('location'), `/connexion?suite=${encodeURIComponent('/p/gestion-salles/')}`);
    assert.equal((await n.appeler('GET', '/studio/moi')).status, 401);
    banc.fournisseur.connecte = compte('awa');
    const fin = await n.aller('/connexion?suite=https%3A%2F%2Failleurs.exemple%2Fp%2Fx%2F', { suivre: true });
    assert.equal(fin.status, 200, 'une adresse d\'ailleurs est ignorée');
    assert.match(fin.texte, /Bonjour Awa Exemple/);
    assert.deepEqual(Object.keys((await n.appeler('GET', '/studio/moi')).corps), ['id', 'identifiant', 'nom', 'administrateur']);
  });

  test('le cookie est illisible par la page et ne porte aucun jeton', async () => {
    const n = banc.navigateur();
    banc.fournisseur.connecte = compte('awa');
    let r = await n.aller('/connexion');
    r = await n.aller(r.entetes.get('location'));
    r = await n.aller(r.entetes.get('location'));
    const poses = r.entetes.getSetCookie().filter((c) => c.startsWith('defar-studio='));
    assert.equal(poses.length, 1);
    assert.match(poses[0], /^defar-studio=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax$/);
  });

  test('compte non admis, courriel non vérifié, identifiant repris par un autre compte', async () => {
    const n = banc.navigateur();
    assert.equal((await n.connecter(compte('inconnu'))).status, 403);
    assert.equal((await n.appeler('GET', '/studio/moi')).status, 401);
    banc.admettre('khady');
    assert.equal((await n.connecter({ ...compte('khady'), email_verified: false })).status, 403);
    assert.equal((await n.connecter(compte('khady'))).status, 200);
    // Le compte est lié à son sujet : un autre sujet au même courriel n'entre pas.
    assert.equal((await banc.navigateur().connecter({ ...compte('khady'), sub: 'autre' })).status, 403);
  });

  test('retour falsifié : autre navigateur, code rejoué, jeton d\'un autre client, nonce changé', async () => {
    banc.fournisseur.connecte = compte('awa');
    const n = banc.navigateur();
    const depart = await n.aller('/connexion');
    const retour = (await n.aller(depart.entetes.get('location'))).entetes.get('location');
    assert.equal((await banc.navigateur().aller(retour)).status, 400, 'le retour est lié au navigateur du départ');
    assert.equal((await n.aller(retour)).status, 302);
    assert.equal((await n.aller(retour)).status, 400, 'un retour ne sert qu\'une fois');
    for (const change of [{ aud: 'autre-client' }, { nonce: 'autre' }, { iss: 'https://ailleurs.exemple' }, { exp: 1 }]) {
      banc.fournisseur.alterer = (j) => ({ ...j, ...change });
      assert.equal((await banc.navigateur().connecter(compte('awa'))).status, 400, JSON.stringify(change));
    }
    banc.fournisseur.alterer = (j) => j;
  });

  test('déconnexion : la session ne vaut plus, même si le cookie est gardé', async () => {
    const n = await banc.connecter('awa');
    const garde = new Map([...n.cookies].map(([k, v]) => [k, new Map(v)]));
    assert.equal((await n.appeler('POST', '/studio/deconnexion')).status, 200);
    for (const [k, v] of garde) n.cookies.set(k, v);
    assert.equal((await n.appeler('GET', '/studio/moi')).status, 401);
  });

  test('un autre nom d\'hôte est refusé', async () => {
    const r = await fetch(`http://localhost:${banc.config.port}/`);
    assert.equal(r.status, 421);
  });
});

describe('Studio Web : projets, membres et travail', () => {
  let banc;
  const qui = {};
  before(async () => {
    banc = await ouvrirBanc();
    banc.admettre('awa', 'moussa', 'fatou', 'paul');
    await banc.installer('gestion-salles', { moussa: 'responsable', awa: 'concepteur', fatou: 'lecteur' });
    await banc.installer('conges', { paul: 'responsable' });
    for (const n of ['awa', 'moussa', 'fatou', 'paul', 'oumar']) qui[n] = await banc.connecter(n);
  });
  after(() => banc.fermer());
  const source = (projet, f) => readFileSync(join(banc.donnees, 'projets', projet, f), 'utf8');
  const saisie = async (n) => {
    const element = { sorte: 'entite', module: 'reservations', nom: 'Salle' };
    const fiche = (await n.appeler('GET', `${P}/api/modele/element?sorte=entite&module=reservations&nom=Salle`)).corps;
    return n.appeler('POST', `${P}/api/saisies`, { element, empreinteElement: fiche.empreinteElement, operation: { op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: `note${Date.now()}`, definition: { type: 'text', label: 'Note' } } });
  };

  test('chacun voit ses projets, et la page d\'un projet n\'expose ni jeton ni dossier', async () => {
    assert.deepEqual((await qui.awa.appeler('GET', '/studio/projets')).corps.projets.map((p) => [p.id, p.droit]), [['gestion-salles', 'concepteur']]);
    assert.deepEqual((await qui.oumar.appeler('GET', '/studio/projets')).corps.projets, [], 'l\'administrateur ne lit pas les projets des autres');
    const page = await qui.fatou.aller(`${P}/`, { entetes: { accept: 'text/html' } });
    assert.equal(page.status, 200);
    assert.match(page.texte, /\/client\/studio\.js/);
    assert.equal((await qui.fatou.aller('/client/studio.js')).status, 200);
    const projet = await qui.fatou.appeler('GET', `${P}/api/projet`);
    assert.equal(projet.status, 200);
    const { jeton } = await banc.passerelle.processus.ouvert('gestion-salles').pret;
    for (const r of [page, projet]) { assert.ok(!r.texte.includes(jeton)); assert.ok(!r.texte.includes(banc.donnees)); }
  });

  test('une saisie va dans un brouillon ; la deuxième personne attend la main', async () => {
    const avant = source('gestion-salles', 'modules/reservations/domain.json');
    const r = await saisie(qui.awa);
    assert.equal(r.status, 200, r.texte);
    assert.equal(source('gestion-salles', 'modules/reservations/domain.json'), avant, 'le projet publié ne change pas');
    const refus = await qui.moussa.appeler('POST', `${P}/api/brouillon/abandonner`);
    assert.equal(refus.status, 409);
    assert.match(refus.corps.erreur, /Awa Exemple modifie ce projet/);
    assert.equal((await qui.moussa.appeler('GET', `${P}/api/brouillon`)).corps.ouvert.ouvert !== undefined, true, 'lire reste possible');
    assert.equal((await qui.awa.appeler('POST', '/studio/projets/gestion-salles/main', { action: 'reprendre' })).status, 403);
    assert.equal((await qui.moussa.appeler('POST', '/studio/projets/gestion-salles/main', { action: 'reprendre' })).corps.main.nom, 'Moussa Exemple');
    assert.equal((await saisie(qui.awa)).status, 409, 'Awa a perdu la main');
    assert.ok((await qui.moussa.appeler('GET', `${P}/api/brouillon`)).corps.etapes.length, 'son travail est gardé');
    const publie = await qui.moussa.appeler('POST', `${P}/api/brouillon/publier`);
    assert.equal(publie.status, 200, publie.texte);
    assert.notEqual(source('gestion-salles', 'modules/reservations/domain.json'), avant);
    await qui.moussa.appeler('POST', '/studio/projets/gestion-salles/main', { action: 'rendre' });
    assert.equal((await qui.fatou.appeler('GET', '/studio/projets/gestion-salles/main')).corps.main, null);
  });

  test('sans brouillon, une décision en ouvre un au lieu d\'écrire dans le projet', async () => {
    assert.equal((await qui.awa.appeler('GET', `${P}/api/brouillon`)).corps.ouvert, null);
    const avant = source('gestion-salles', 'modules/reservations/domain.json');
    const p = await qui.awa.appeler('POST', `${P}/api/propositions`, { demande: 'Noter l\'étage', perimetre: [{ module: 'reservations', entite: 'Salle' }], operations: [{ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'etageNote', definition: { type: 'text', label: 'Étage' }, pourquoi: 'demande' }] });
    assert.equal(p.status, 201, p.texte);
    const r = await qui.awa.appeler('POST', `${P}/api/propositions/${p.corps.id}/accepter`, {});
    assert.equal(r.status, 200, r.texte);
    assert.equal(source('gestion-salles', 'modules/reservations/domain.json'), avant);
    assert.ok((await qui.awa.appeler('GET', `${P}/api/brouillon`)).corps.ouvert);
    assert.equal((await qui.awa.appeler('POST', `${P}/api/brouillon/abandonner`)).status, 200);
    await qui.awa.appeler('POST', '/studio/projets/gestion-salles/main', { action: 'rendre' });
  });

  test('créer un projet : vide, à soi, et invisible des autres', async () => {
    const r = await qui.awa.appeler('POST', '/studio/projets', { libelle: 'Congés annuels' });
    assert.equal(r.status, 201, r.texte);
    assert.equal(r.corps.id, 'conges-annuels');
    assert.equal((await qui.awa.appeler('POST', '/studio/projets', { libelle: 'Congés annuels' })).corps.id, 'conges-annuels-2');
    assert.equal((await qui.awa.appeler('GET', '/p/conges-annuels/api/projet')).corps.app.label, 'Congés annuels');
    assert.equal((await qui.moussa.appeler('GET', '/p/conges-annuels/api/projet')).status, 404);
    for (const libelle of ['', '   ', '2027', 'x'.repeat(81), 12]) assert.equal((await qui.awa.appeler('POST', '/studio/projets', { libelle })).status, 400);
    assert.ok(!readdirSync(join(banc.donnees, 'projets')).some((d) => d.startsWith('.attente')));
  });

  test('membres : le responsable les gère, le dernier responsable reste, un retrait vaut aussitôt', async () => {
    const M = '/studio/projets/gestion-salles/membres';
    assert.equal((await qui.awa.appeler('POST', M, { identifiant: 'paul@exemple.test', droit: 'lecteur' })).status, 403);
    assert.equal((await qui.moussa.appeler('POST', M, { identifiant: 'nul@exemple.test', droit: 'lecteur' })).corps.code, 'personne-non-admise');
    assert.equal((await qui.moussa.appeler('POST', M, { identifiant: 'paul@exemple.test', droit: 'chef' })).status, 400);
    assert.equal((await qui.moussa.appeler('POST', M, { identifiant: 'moussa@exemple.test', droit: 'lecteur' })).corps.code, 'dernier-responsable');
    assert.equal((await qui.moussa.appeler('DELETE', `${M}/${banc.idDe('moussa')}`)).corps.code, 'dernier-responsable');
    assert.equal((await qui.moussa.appeler('POST', M, { identifiant: 'paul@exemple.test', droit: 'lecteur' })).status, 200);
    assert.equal((await qui.paul.appeler('GET', `${P}/api/projet`)).status, 200);

    // Flux ouvert : coupé au retrait.
    const cookie = [...qui.paul.cookies.get(new URL(banc.config.adresse).host)].map(([k, v]) => `${k}=${v}`).join('; ');
    const { ticket } = (await qui.paul.appeler('POST', `${P}/api/flux/ticket`)).corps;
    const flux = await fetch(`${banc.config.adresse}${P}/api/flux?ticket=${encodeURIComponent(ticket)}`, { headers: { cookie } });
    assert.equal(flux.status, 200);
    const lecteur = flux.body.getReader();
    assert.match(new TextDecoder().decode((await lecteur.read()).value), /bonjour|:/);
    assert.equal((await qui.moussa.appeler('DELETE', `${M}/${banc.idDe('paul')}`)).status, 200);
    while (!(await lecteur.read()).done) { /* jusqu'à la coupure */ }
    assert.equal((await qui.paul.appeler('GET', `${P}/api/projet`)).status, 404);
  });

  test('personnes : réservé à l\'administrateur ; une personne écartée perd l\'accès aussitôt', async () => {
    assert.equal((await qui.moussa.appeler('GET', '/studio/personnes')).status, 404);
    const r = await qui.oumar.appeler('POST', '/studio/personnes', { identifiant: 'khady@exemple.test' });
    assert.equal(r.status, 201);
    const khady = await banc.connecter('khady');
    assert.equal((await khady.appeler('GET', '/studio/moi')).status, 200);
    assert.equal((await qui.oumar.appeler('DELETE', `/studio/personnes/${r.corps.id}`)).status, 200);
    assert.equal((await khady.appeler('GET', '/studio/moi')).status, 401);
    assert.equal((await qui.oumar.appeler('DELETE', `/studio/personnes/${banc.idDe('paul')}`)).corps.code, 'dernier-responsable');
    assert.equal((await qui.oumar.appeler('DELETE', `/studio/personnes/${banc.idDe('oumar')}`)).corps.code, 'dernier-administrateur');
  });

  test('essai et maquettes : sur l\'autre adresse, par un billet à usage unique, sans la session du studio', async () => {
    const r = await qui.fatou.appeler('POST', `${P}/api/essayer`);
    assert.equal(r.status, 200, r.texte);
    assert.ok(r.corps.url.startsWith(`${banc.config.adresseEssai}/__entrer?billet=`));
    assert.ok(!r.texte.includes(banc.donnees) && !r.texte.includes('127.0.0.1'));
    assert.equal((await qui.paul.aller(`${banc.config.adresseEssai}/api/meta/public`)).status, 403, 'sans billet');
    const entree = await qui.fatou.aller(r.corps.url);
    assert.equal(entree.status, 302);
    assert.equal((await qui.paul.aller(r.corps.url)).status, 403, 'le billet a servi');
    const meta = await qui.fatou.aller(`${banc.config.adresseEssai}/api/meta/public`);
    assert.equal(meta.status, 200, meta.texte);
    const [cookiesStudio, cookiesEssai] = [banc.config.adresse, banc.config.adresseEssai].map((a) => qui.fatou.cookies.get(new URL(a).host));
    assert.deepEqual([[...cookiesStudio.keys()], [...cookiesEssai.keys()]], [['defar-studio'], ['defar-essai']]);

    const m = await qui.fatou.appeler('POST', `${P}/api/maquettes`);
    assert.equal(m.status, 200, m.texte);
    const page = await qui.fatou.aller(m.corps.url, { suivre: true });
    assert.equal(page.status, 200);
    assert.match(page.texte, /<html/);
  });

  test('le journal dit qui a fait quoi, sans contenu saisi', () => {
    const lignes = readFileSync(banc.registre.journalFichier, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    for (const acte of ['connexion', 'projet-cree', 'membre-defini', 'membre-retire', 'main-prise', 'main-reprise', 'publication', 'personne-ecartee']) assert.ok(lignes.some((l) => l.acte === acte), acte);
    assert.equal(lignes.find((l) => l.acte === 'publication').par.nom, 'Moussa Exemple');
    assert.ok(!JSON.stringify(lignes).includes('Étage'));
  });
});

describe('Studio Web : isolement des projets', () => {
  let banc;
  before(async () => { banc = await ouvrirBanc({ limites: { requete: 1500, projetsOuverts: 2 } }); banc.admettre('awa'); });
  after(() => banc.fermer());

  test('un processus tué se relance, brouillon intact ; un calcul sans fin est arrêté ; le plafond ferme le plus ancien', async () => {
    const awa = await banc.connecter('awa');
    for (const e of ['gestion-salles', 'conges', 'suivi-achats']) await banc.installer(e, { awa: 'responsable' });
    assert.equal((await awa.appeler('POST', `${P}/api/brouillon/ouvrir`, { nom: 'Essai' })).status, 200);
    const o = banc.passerelle.processus.ouvert('gestion-salles');
    await banc.passerelle.processus.tuer(o);
    assert.equal((await awa.appeler('GET', `${P}/api/brouillon`)).corps.ouvert.nom, 'Essai');

    // Processus figé : l'autre projet répond, puis le délai le tue.
    const fige = banc.passerelle.processus.ouvert('gestion-salles').enfant;
    fige.kill('SIGSTOP');
    const attente = awa.appeler('GET', `${P}/api/brouillon`);
    assert.equal((await awa.appeler('GET', '/p/conges/api/projet')).status, 200);
    const r = await attente;
    assert.equal(r.status, 504);
    assert.equal(r.corps.code, 'delai-depasse');
    assert.equal((await awa.appeler('GET', `${P}/api/brouillon`)).corps.ouvert.nom, 'Essai');

    assert.equal((await awa.appeler('GET', '/p/suivi-achats/api/projet')).status, 200);
    assert.equal(banc.passerelle.processus.ouvert('conges'), null, 'le plus anciennement servi a cédé la place');
  });
});

// Parcours dans un navigateur : le client du studio, tel quel, sous l'adresse d'un projet.
const wf = process.env.DEFAR_WF;
let chromium = null;
try { ({ chromium } = (await import('playwright')).default ?? await import('playwright')); } catch { /* absent : test sauté */ }
const exige = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
test('Studio Web dans un navigateur : connexion, projet, flux, essai', { skip: !exige && (!wf || !chromium) && 'wf ou Playwright absent' }, async () => {
  assert.ok(wf && chromium, 'wf et Playwright sont exigés');
  const banc = await ouvrirBanc({ wf });
  const navigateur = await chromium.launch();
  try {
    banc.admettre('awa');
    await banc.installer('gestion-salles', { awa: 'responsable' });
    banc.fournisseur.connecte = compte('awa');
    const page = await navigateur.newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) erreurs.push(`${r.status()} ${r.url()}`); });
    await page.goto(`${banc.config.adresse}/`);
    await page.getByRole('link', { name: 'gestion-salles' }).click();
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
    assert.match(page.url(), /\/p\/gestion-salles\/$/);
    await page.goto(`${banc.config.adresse}${P}/#/modele/objets/reservations/Salle`);
    await page.getByText('Salle', { exact: true }).first().waitFor();
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
