// Comptes propres au Studio Web (docs/studio-web.md) : page de connexion, invitation à usage unique, essais limités,
// changement de mot de passe, fournisseur d'identité en option. Personnes fictives.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerComptes, defautDuMotDePasse, DUREE_INVITATION } from '../src/studio-web/comptes.js';
import { compte, ouvrirBanc, RACINE } from './studio-web/banc.js';

const PHRASE = 'trois baobabs au bord';
const AUTRE = 'la pirogue bleue rentre tard';

describe('Studio Web : règles des comptes', () => {
  let donnees;
  before(() => { donnees = mkdtempSync(join(tmpdir(), 'defar-test-comptes-')); mkdirSync(join(donnees, 'studio')); });
  after(() => rmSync(donnees, { recursive: true, force: true }));

  test('un mot de passe facile à deviner est refusé avec sa raison', () => {
    const awa = { identifiant: 'awa.exemple@exemple.test', nom: 'Awa Exemple' };
    for (const [m, raison] of [['court', /12 caractères/], ['aaaaaaaaaaaaaaa', /différents/], ['exemple-2026-studio', /nom/], ['motdepasse2026', /deviner/], ['x'.repeat(201), /au plus/], [null, /attendu/]]) assert.match(defautDuMotDePasse(m, awa), raison);
    assert.equal(defautDuMotDePasse(PHRASE, awa), null);
  });

  test('un lien sert une fois, sept jours, et le dernier remplace les autres', async () => {
    let t = Date.now();
    const c = creerComptes({ donnees }, { maintenant: () => t });
    const premier = c.inviter('u1').secret;
    const { secret } = c.inviter('u1');
    assert.equal(c.invitee(premier), null);
    assert.equal(c.invitee(secret), 'u1');
    const deux = await Promise.all([c.accepter(secret, PHRASE), c.accepter(secret, AUTRE)]);
    assert.deepEqual(deux.filter(Boolean), ['u1'], 'deux envois ensemble : un seul passe');
    const tardif = c.inviter('u1').secret;
    t += DUREE_INVITATION;
    assert.equal(await c.accepter(tardif, AUTRE), null);
    const garde = readFileSync(join(donnees, 'studio/comptes.json'), 'utf8');
    for (const s of [PHRASE, AUTRE, secret, tardif]) assert.ok(!garde.includes(s), 'aucun secret en clair');
  });

  test('après cinq essais manqués, il faut attendre, même lancés ensemble et même pour un inconnu', async () => {
    let t = Date.now();
    const c = creerComptes({ donnees }, { maintenant: () => t });
    await c.accepter(c.inviter('u2').secret, PHRASE);
    for (const [identifiant, personne] of [['moussa', 'u2'], ['inconnu', null]]) {
      const r = await Promise.allSettled(Array.from({ length: 8 }, () => c.verifier(identifiant, personne, 'faux')));
      assert.deepEqual([r.filter((x) => x.value === false).length, r.filter((x) => x.reason?.code === 'trop-d-essais').length], [5, 3]);
    }
    await assert.rejects(c.verifier('MOUSSA ', 'u2', PHRASE), { status: 429 });
    assert.deepEqual([c.attente(' Moussa'), c.attente('inconnu'), c.attente('autre')], [60000, 60000, 0]);
    t += 60 * 1000;
    assert.equal(await c.verifier('moussa', 'u2', 'faux'), false);
    await assert.rejects(c.verifier('moussa', 'u2', PHRASE), /2 min/);
    t += 2 * 60 * 1000;
    assert.equal(await c.verifier('moussa', 'u2', PHRASE), true);
    assert.equal(await c.verifier('moussa', 'u2', 'faux'), false, 'un succès remet le compte à zéro');
  });

  test('les couleurs des pages sont celles du système de design', () => {
    const { tokens } = JSON.parse(readFileSync(join(RACINE, 'docs/design/systeme-atelier/tokens.json'), 'utf8')).color;
    const [clair, sombre] = readFileSync(join(RACINE, 'src/studio-web/pages.css'), 'utf8').split('@media (prefers-color-scheme: dark)');
    for (const [css, theme] of [[clair, 'light'], [sombre, 'dark']]) {
      const lues = [...css.matchAll(/--([a-z-]+): (#[0-9a-f]{6})/g)];
      assert.equal(lues.length, 14);
      for (const [, nom, valeur] of lues) assert.equal(valeur, tokens.find((x) => x.name === nom).value[theme], `${nom} (${theme})`);
    }
  });
});

describe('Studio Web : sa propre page de connexion', () => {
  let banc;
  let admin;
  const inviter = async (nom) => (await admin.appeler('POST', '/studio/personnes', { identifiant: `${nom}@exemple.test`, nom: `${nom} Exemple` })).corps;
  const jetonDe = (invitation) => new URL(invitation.url).searchParams.get('jeton');
  const choisir = (n, invitation, motDePasse = PHRASE) => n.envoyer('/invitation', { jeton: jetonDe(invitation), motDePasse, confirmation: motDePasse });
  before(async () => {
    banc = await ouvrirBanc({ comptes: true, organisation: false });
    admin = banc.navigateur();
    const secret = creerComptes(banc.config).inviter(banc.idDe('oumar')).secret;
    assert.equal((await admin.envoyer('/invitation', { jeton: secret, motDePasse: PHRASE, confirmation: PHRASE })).status, 303);
  });
  after(() => banc.fermer());

  test('de l\'invitation à la session, puis connexion sur la page du studio', async () => {
    const p = await inviter('khady');
    assert.ok(new Date(p.invitation.jusqua) > new Date());
    const n = banc.navigateur();
    for (let i = 0; i < 2; i += 1) assert.match((await n.aller(p.invitation.url)).texte, /khady@exemple\.test/, 'ouvrir le lien ne le consomme pas');
    assert.match((await choisir(n, p.invitation, 'court')).texte, /12 caractères au moins/);
    assert.match((await n.envoyer('/invitation', { jeton: jetonDe(p.invitation), motDePasse: PHRASE, confirmation: AUTRE })).texte, /différentes/);
    assert.equal((await choisir(n, p.invitation)).status, 303);
    assert.equal((await n.appeler('GET', '/studio/moi')).corps.id, p.id);
    assert.equal((await choisir(banc.navigateur(), p.invitation)).status, 410);

    const autre = banc.navigateur();
    const depart = await autre.aller('/p/x/', { suivre: true });
    assert.equal(depart.status, 200);
    assert.match(depart.texte, /name="suite" value="\/p\/x\/"/);
    assert.doesNotMatch(depart.texte, /organisation/);
    const entree = await autre.envoyer('/connexion', { identifiant: ' KHADY@exemple.test', motDePasse: PHRASE, suite: '/p/x/' });
    assert.deepEqual([entree.status, entree.entetes.get('location')], [303, '/p/x/']);
    assert.match(entree.entetes.getSetCookie()[0], /^defar-studio=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax$/);
    assert.equal((await banc.navigateur().envoyer('/connexion', { identifiant: 'khady@exemple.test', motDePasse: PHRASE, suite: 'https://ailleurs.exemple/' })).entetes.get('location'), '/');
    assert.equal((await autre.appeler('POST', '/studio/deconnexion')).corps.url, `${banc.config.adresse}/`);
    assert.equal((await autre.appeler('GET', '/studio/moi')).status, 401);
  });

  test('même réponse pour un inconnu et pour un mauvais mot de passe ; rien n\'est renvoyé tel quel', async () => {
    const n = banc.navigateur();
    const [a, b] = [await n.envoyer('/connexion', { identifiant: 'khady@exemple.test', motDePasse: 'faux' }), await n.envoyer('/connexion', { identifiant: 'personne@exemple.test', motDePasse: 'faux' })];
    assert.deepEqual([a.status, b.status], [401, 401]);
    assert.equal(a.texte.replaceAll('khady', 'personne'), b.texte);
    assert.doesNotMatch(a.texte, /faux/);
    assert.doesNotMatch((await n.envoyer('/connexion', { identifiant: '"><script>x</script>', motDePasse: 'faux' })).texte, /<script>/);
  });

  test('trop d\'essais : la durée est donnée, les champs sont inactifs, l\'identifiant est gardé', async () => {
    await inviter('fatou');
    const n = banc.navigateur();
    assert.match((await n.envoyer('/connexion', { identifiant: 'fatou@exemple.test', motDePasse: '' })).texte, /Écrivez votre identifiant et votre mot de passe\./, 'un champ vide ne compte pas comme un essai');
    for (let i = 0; i < 4; i += 1) assert.equal((await n.envoyer('/connexion', { identifiant: 'fatou@exemple.test', motDePasse: 'faux' })).status, 401);
    const r = await n.envoyer('/connexion', { identifiant: 'fatou@exemple.test', motDePasse: 'faux' });
    assert.equal(r.status, 429);
    assert.match(r.texte, /réessayer dans 1 minute\./);
    assert.match(r.texte, /data-attente="\d+"/);
    assert.match(r.texte, /value="fatou@exemple\.test"[^>]* readonly/);
    assert.match(r.texte, /<button type="submit" disabled>/);
    assert.deepEqual((await n.appeler('POST', '/studio/reconnexion', { identifiant: 'fatou@exemple.test', motDePasse: PHRASE })).corps.code, 'trop-d-essais', 'les essais se comptent ensemble');
  });

  test('session expirée : la page le dit et revient à la page interne ; la reconnexion sur place rend une session', async () => {
    const p = await inviter('ndeye');
    const n = banc.navigateur();
    await choisir(n, p.invitation);
    assert.deepEqual([(await n.appeler('GET', '/studio/moi')).corps].map((m) => [m.motDePasse, m.organisation]), [[true, false]]);
    n.cookies.get(new URL(banc.config.adresse).host).set('defar-studio', 'perime');
    const page = await n.aller('/connexion?suite=/p/x/');
    assert.match(page.texte, /<h1>Votre session a expiré/);
    assert.match(page.texte, /vous reviendrez à la page que vous aviez ouverte/);
    assert.doesNotMatch((await banc.navigateur().aller('/connexion?suite=/p/x/')).texte, /expiré/);
    const suite = '/p/x/#/modele/objets/reservations/Salle';
    assert.equal((await n.envoyer('/connexion', { identifiant: p.identifiant, motDePasse: PHRASE, suite, expiree: '1' })).entetes.get('location'), suite);
    for (const ancre of ['#autre', '#/a\r\nSet-Cookie: x=1', `#/${'a'.repeat(600)}`]) assert.doesNotMatch((await banc.navigateur().envoyer('/connexion', { identifiant: p.identifiant, motDePasse: PHRASE, suite: `/p/x/${ancre}` })).entetes.get('location'), /autre|\s|aaa/);

    n.cookies.get(new URL(banc.config.adresse).host).set('defar-studio', 'perime');
    const reprendre = (identifiant, motDePasse) => n.appeler('POST', '/studio/reconnexion', { identifiant, motDePasse });
    const refus = await reprendre(p.identifiant, 'faux');
    assert.deepEqual([refus.status, refus.corps.code], [401, 'mot-de-passe-refuse']);
    assert.deepEqual((await reprendre('personne-ici@exemple.test', 'faux')).corps, refus.corps, 'même réponse pour un inconnu');
    assert.equal((await n.aller('/studio/reconnexion', { methode: 'POST', corps: { identifiant: p.identifiant, motDePasse: PHRASE } })).status, 403, 'une page d\'ailleurs ne connecte personne');
    assert.equal((await reprendre(p.identifiant, PHRASE)).corps.id, p.id);
    assert.equal((await n.appeler('GET', '/studio/moi')).corps.id, p.id);
  });

  test('l\'écran de changement du mot de passe', async () => {
    const p = await inviter('aissatou');
    const [n, ailleurs] = [banc.navigateur(), banc.navigateur()];
    assert.equal((await n.aller('/mot-de-passe')).status, 302, 'il faut être connecté');
    await choisir(n, p.invitation);
    await ailleurs.envoyer('/connexion', { identifiant: p.identifiant, motDePasse: PHRASE });
    assert.match((await n.aller('/mot-de-passe?retour=/p/x/')).texte, /href="\/p\/x\/">Annuler/);
    const changer = (actuel, motDePasse, confirmation = motDePasse) => n.envoyer('/mot-de-passe', { actuel, motDePasse, confirmation, retour: 'https://ailleurs.exemple/' });
    for (const [r, attendu] of [[await changer('', AUTRE), /Écrivez votre mot de passe actuel/], [await changer(PHRASE, 'court'), /id="motDePasse"[^>]*aria-invalid/], [await changer(PHRASE, AUTRE, PHRASE), /id="confirmation"[^>]*aria-invalid/], [await changer('faux', AUTRE), /Le mot de passe actuel n&#39;est pas le bon/]]) {
      assert.ok([400, 403].includes(r.status));
      assert.match(r.texte, attendu);
    }
    const fait = await changer(PHRASE, AUTRE);
    assert.match(fait.texte, /Votre mot de passe est changé/);
    assert.match(fait.texte, /href="\/">Revenir au studio/);
    assert.deepEqual([(await n.appeler('GET', '/studio/moi')).status, (await ailleurs.appeler('GET', '/studio/moi')).status], [200, 401]);
  });

  test('un formulaire venu d\'un autre site est refusé', async () => {
    const n = banc.navigateur();
    for (const origin of ['https://ailleurs.exemple', 'null', '']) assert.equal((await n.envoyer('/connexion', { identifiant: 'khady@exemple.test', motDePasse: PHRASE }, { origin })).status, 403, origin);
  });

  test('changer son mot de passe ferme les autres sessions ; un nouveau lien aussi', async () => {
    const p = await inviter('modou');
    const [ici, ailleurs] = [banc.navigateur(), banc.navigateur()];
    await choisir(ici, p.invitation);
    assert.equal((await ailleurs.envoyer('/connexion', { identifiant: p.identifiant, motDePasse: PHRASE })).status, 303);
    assert.equal((await ici.appeler('POST', '/studio/mot-de-passe', { actuel: 'faux', nouveau: AUTRE })).status, 403);
    assert.equal((await ici.appeler('POST', '/studio/mot-de-passe', { actuel: PHRASE, nouveau: 'court' })).status, 400);
    assert.equal((await ici.appeler('POST', '/studio/mot-de-passe', { actuel: PHRASE, nouveau: AUTRE })).status, 200);
    assert.deepEqual([(await ici.appeler('GET', '/studio/moi')).status, (await ailleurs.appeler('GET', '/studio/moi')).status], [200, 401]);
    assert.equal((await ailleurs.envoyer('/connexion', { identifiant: p.identifiant, motDePasse: PHRASE })).status, 401);
    // Oublié : l'administrateur donne un lien ; personne d'autre ne le peut.
    assert.equal((await ici.appeler('POST', `/studio/personnes/${p.id}/invitation`)).status, 404);
    const { invitation } = (await admin.appeler('POST', `/studio/personnes/${p.id}/invitation`)).corps;
    assert.equal((await choisir(ailleurs, invitation)).status, 303);
    assert.equal((await ici.appeler('GET', '/studio/moi')).status, 401);
  });

  test('une personne écartée n\'entre plus, et revient sans son ancien mot de passe', async () => {
    const p = await inviter('coumba');
    const n = banc.navigateur();
    await choisir(n, p.invitation);
    const { invitation } = (await admin.appeler('POST', `/studio/personnes/${p.id}/invitation`)).corps;
    assert.equal((await admin.appeler('DELETE', `/studio/personnes/${p.id}`)).status, 200);
    assert.equal((await n.appeler('GET', '/studio/moi')).status, 401);
    assert.equal((await choisir(n, invitation)).status, 410);
    await inviter('coumba');
    assert.equal((await n.envoyer('/connexion', { identifiant: p.identifiant, motDePasse: PHRASE })).status, 401);
  });

  test('ni le journal ni le registre ne gardent un secret', () => {
    const lu = ['journal.ndjson', 'registre.json', 'comptes.json'].map((f) => readFileSync(join(banc.donnees, 'studio', f), 'utf8')).join('');
    for (const s of [PHRASE, AUTRE, 'faux', 'jeton=']) assert.ok(!lu.includes(s), s);
    for (const acte of ['invitation', 'mot-de-passe-choisi', 'mot-de-passe-change', 'connexion', 'connexion-refusee']) assert.ok(lu.includes(`"acte":"${acte}"`), acte);
  });

  test('la ligne de commande admet une personne et donne son lien', async () => {
    const env = { PATH: process.env.PATH, DEFAR_STUDIO_DONNEES: banc.donnees, DEFAR_STUDIO_ADRESSE: banc.config.adresse, DEFAR_STUDIO_ADRESSE_ESSAI: banc.config.adresseEssai };
    const lancer = (...args) => execFileSync(process.execPath, [join(RACINE, 'bin/studio-web.js'), ...args], { env, encoding: 'utf8' });
    lancer('admettre', 'binta@exemple.test');
    const url = /http\S+/.exec(lancer('inviter', 'binta@exemple.test'))[0];
    const n = banc.navigateur();
    assert.equal((await choisir(n, { url })).status, 303);
    assert.equal((await n.appeler('GET', '/studio/moi')).corps.identifiant, 'binta@exemple.test');
  });
});

test('Studio Web : le fournisseur de l\'organisation s\'ajoute à la page du studio', async () => {
  const banc = await ouvrirBanc({ comptes: true });
  try {
    banc.admettre('awa');
    const n = banc.navigateur();
    assert.match((await n.aller('/connexion')).texte, /href="\/connexion\/organisation\?suite=%2F">Continuer avec le compte de l'organisation/);
    banc.fournisseur.connecte = compte('awa');
    assert.equal((await n.aller('/connexion/organisation?suite=/', { suivre: true })).status, 200);
    assert.equal((await n.appeler('GET', '/studio/moi')).corps.id, banc.idDe('awa'));
  } finally { await banc.fermer(); }
});
