// Studio Web (docs/studio-web.md) : connexion par un fournisseur d'identité d'essai, projets et membres, main, brouillon
// avant toute écriture, essai sur son adresse, isolement des processus. Personnes et projets fictifs.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lireConfiguration } from '../src/studio-web/configuration.js';
import { creerComptes } from '../src/studio-web/comptes.js';
import { creerMains } from '../src/studio-web/main.js';
import { environnementDUnProjet } from '../src/studio-web/processus.js';
import { nomTechnique } from '../src/studio-web/registre.js';
import { creerRevisions } from '../src/studio-web/revisions.js';
import { creerMagasin } from '../src/studio-web/sessions.js';
import { ecrireZip } from '../src/tableur/ecrire-zip.js';
import { ouvrirZip } from '../src/tableur/zip.js';
import { compte, ouvrirBanc } from './studio-web/banc.js';

const P = '/p/gestion-salles';

describe('Studio Web : réglages et briques', () => {
  const env = { DEFAR_STUDIO_DONNEES: '/tmp/d', DEFAR_STUDIO_ADRESSE: 'https://studio.exemple', DEFAR_STUDIO_ADRESSE_ESSAI: 'https://essai-studio.exemple' };
  const organisation = { DEFAR_STUDIO_OIDC_EMETTEUR: 'https://identite.exemple', DEFAR_STUDIO_OIDC_CLIENT: 'studio' };
  test('un réglage absent ou dangereux arrête le lancement', () => {
    assert.equal(lireConfiguration(env).adresse, 'https://studio.exemple');
    for (const k of Object.keys(env)) assert.throws(() => lireConfiguration({ ...env, [k]: '' }), new RegExp(k));
    assert.throws(() => lireConfiguration({ ...env, DEFAR_STUDIO_ADRESSE: 'http://studio.exemple' }), /https est obligatoire/);
    assert.throws(() => lireConfiguration({ ...env, DEFAR_STUDIO_ADRESSE_ESSAI: 'https://studio.exemple:8443' }), /nom différent/);
    assert.throws(() => lireConfiguration({ ...env, ...organisation, DEFAR_STUDIO_OIDC_EMETTEUR: 'http://identite.exemple' }), /https est obligatoire/);
    assert.throws(() => lireConfiguration({ ...env, ...organisation, DEFAR_STUDIO_OIDC_CLIENT: '' }), /DEFAR_STUDIO_OIDC_CLIENT/);
    // Keycloak est une option : sans lui, les comptes du studio ; avec lui, les deux, ou lui seul.
    assert.deepEqual([lireConfiguration(env).comptes, lireConfiguration(env).oidc], [true, null]);
    assert.equal(lireConfiguration({ ...env, ...organisation }).comptes, true);
    assert.equal(lireConfiguration({ ...env, ...organisation, DEFAR_STUDIO_COMPTES: 'non' }).comptes, false);
    assert.throws(() => lireConfiguration({ ...env, DEFAR_STUDIO_COMPTES: 'non' }), /personne ne pourrait se connecter/);
  });
  test('l\'assistant : éteint sans clé ; avec elle, un plafond et un modèle au tarif connu', () => {
    assert.equal(lireConfiguration(env).ia, null);
    const ia = { ...env, DEFAR_STUDIO_IA_CLE: 'cle-secrete' };
    for (const v of [undefined, '', '0', '-1', 'x']) assert.throws(() => lireConfiguration({ ...ia, DEFAR_STUDIO_IA_PLAFOND_MOIS: v }), (e) => /PLAFOND_MOIS/.test(e.message) && !e.message.includes('cle-secrete'));
    assert.throws(() => lireConfiguration({ ...ia, DEFAR_STUDIO_IA_PLAFOND_MOIS: '20', DEFAR_STUDIO_IA_MODELE: 'inconnu' }), /tarif/);
    assert.deepEqual(lireConfiguration({ ...ia, DEFAR_STUDIO_IA_PLAFOND_MOIS: '20' }).ia.plafondProjet, 20);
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
    assert.match(fin.texte, /Compte de Awa Exemple/);
    assert.deepEqual(Object.keys((await n.appeler('GET', '/studio/moi')).corps), ['id', 'identifiant', 'nom', 'administrateur', 'motDePasse', 'organisation']);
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
    assert.equal((await n.aller(retour)).status, 303);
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
    const publie = await qui.moussa.appeler('POST', `${P}/api/brouillon/publier`, { phrase: 'Ajoute une note à la salle' });
    assert.equal(publie.status, 200, publie.texte);
    assert.notEqual(source('gestion-salles', 'modules/reservations/domain.json'), avant);
    await qui.moussa.appeler('POST', '/studio/projets/gestion-salles/main', { action: 'rendre' });
    assert.equal((await qui.fatou.appeler('GET', '/studio/projets/gestion-salles/main')).corps.main, null);
  });

  test('la publication est une version, au nom de qui publie, et chaque acte dit sa personne', async () => {
    const V = '/studio/projets/gestion-salles/versions';
    const { versions } = (await qui.fatou.appeler('GET', V)).corps;
    assert.deepEqual(versions.map((v) => [v.numero, v.par.nom, v.phrase]), [[2, 'Moussa Exemple', 'Ajoute une note à la salle'], [1, 'Studio defar', 'Version de départ']]);
    const changements = (await qui.fatou.appeler('GET', `${V}/${versions[0].id}/changements`)).corps;
    assert.equal(changements.depuis, versions[1].id);
    assert.match(changements.changements[0].resume, /Note/);
    assert.deepEqual((await qui.fatou.appeler('GET', `${V}/${versions[1].id}/changements`)).corps, { depuis: null, changements: [] });
    const fiche = JSON.parse(readFileSync(join(banc.donnees, 'projets/gestion-salles/.defar/brouillons/b1.json'), 'utf8'));
    assert.deepEqual([fiche.acteur.nom, fiche.etapes[0].acteur.nom, fiche.fermePar.nom], ['Awa Exemple', 'Awa Exemple', 'Moussa Exemple']);
    // Le nom vient de la session : une page ne peut pas se dire quelqu'un d'autre.
    const faux = Buffer.from(JSON.stringify({ id: 'x', nom: 'Faux' })).toString('base64url');
    await qui.awa.aller(`${P}/api/brouillon/ouvrir`, { methode: 'POST', corps: { nom: 'Le mien' }, entetes: { origin: banc.config.adresse, 'x-defar-jeton': '', 'x-defar-acteur': faux } });
    assert.equal((await qui.awa.appeler('GET', `${P}/api/brouillon`)).corps.ouvert.acteur.nom, 'Awa Exemple');
    await qui.awa.appeler('POST', `${P}/api/brouillon/abandonner`);
    await qui.awa.appeler('POST', '/studio/projets/gestion-salles/main', { action: 'rendre' });
  });

  test('repartir d\'une version ouvre un brouillon, sans réécrire l\'historique', async () => {
    const V = '/studio/projets/gestion-salles/versions';
    const depart = (await qui.moussa.appeler('GET', V)).corps.versions.at(-1);
    const avant = source('gestion-salles', 'modules/reservations/domain.json');
    assert.equal((await qui.awa.appeler('POST', `${V}/${depart.id}/repartir`)).status, 403);
    assert.equal((await qui.moussa.appeler('POST', `${V}/${'0'.repeat(40)}/repartir`)).status, 404);
    const r = await qui.moussa.appeler('POST', `${V}/${depart.id}/repartir`);
    assert.equal(r.status, 201, r.texte);
    assert.ok(r.corps.changements.length);
    assert.equal(source('gestion-salles', 'modules/reservations/domain.json'), avant);
    assert.equal((await qui.moussa.appeler('POST', `${V}/${depart.id}/repartir`)).corps.code, 'brouillon-ouvert');
    for (const c of ['', '/relecture', '/vues']) assert.equal((await qui.moussa.appeler('GET', `${P}/api/brouillon${c}`)).status, 200, c);
    for (const phrase of ['', '  ', 'x'.repeat(201)]) assert.equal((await qui.moussa.appeler('POST', `${P}/api/brouillon/publier`, { phrase })).status, 400);
    const publie = await qui.moussa.appeler('POST', `${P}/api/brouillon/publier`, { phrase: 'Retire la note\n--author=x' });
    assert.equal(publie.status, 200, publie.texte);
    assert.equal(publie.corps.version.phrase, 'Retire la note --author=x');
    const versions = (await qui.moussa.appeler('GET', V)).corps.versions;
    assert.equal(versions.length, 3);
    assert.deepEqual((await qui.moussa.appeler('GET', `${V}/${versions[0].id}/changements?depuis=${depart.id}`)).corps.changements, [], 'le contenu de départ est revenu');
    assert.equal((await qui.moussa.appeler('POST', `${V}/${depart.id}/repartir`)).corps.code, 'version-identique');
    assert.equal((await qui.paul.appeler('GET', V)).status, 404);
    await qui.moussa.appeler('POST', '/studio/projets/gestion-salles/main', { action: 'rendre' });
  });

  test('exporter puis importer : un projet neuf, ou un brouillon en différences, jamais un remplacement', async () => {
    const G = '/studio/projets/gestion-salles';
    const export1 = await qui.fatou.archive('GET', `${G}/archive`);
    assert.equal(export1.status, 200, 'un lecteur exporte aussi');
    assert.match(export1.entetes.get('content-disposition'), /^attachment; filename="gestion-salles-\d{4}-\d\d-\d\d\.zip"$/);
    assert.equal((await qui.paul.archive('GET', `${G}/archive`)).status, 404);
    assert.equal((await qui.fatou.archive('GET', `${G}/archive?version=${'0'.repeat(40)}`)).status, 404);

    // Ce projet contient du code : il n'entre pas comme projet neuf, et le code du projet présent n'est pas touché.
    const refuse = await qui.awa.archive('POST', '/studio/projets/importer?libelle=Salles', export1.octets);
    assert.deepEqual([refuse.status, refuse.corps.code], [422, 'contient-du-code']);
    assert.ok(refuse.corps.details.length);
    assert.equal((await qui.moussa.archive('POST', `${G}/importer`, export1.octets)).corps.code, 'contient-du-code');

    const { noms, lire } = ouvrirZip(export1.octets);
    const sansCode = noms.filter((n) => !n.includes('/implementations/')).map((n) => [n, n.endsWith('/reservations/domain.json') ? lire(n).toString().replace('"singular": "Salle"', '"singular": "Salle de réunion"') : lire(n)]);
    const archive = ecrireZip(sansCode);
    const identique = ecrireZip(noms.filter((n) => !n.includes('/implementations/')).map((n) => [n, lire(n)]));
    assert.equal((await qui.moussa.archive('POST', `${G}/importer`, identique)).corps.code, 'version-identique');
    for (const p of ['fatou', 'awa']) assert.deepEqual(await qui[p].archive('POST', `${G}/importer`, archive).then((x) => [x.status, x.corps.code]), [403, 'droit-insuffisant'], `${p} n'importe pas dans ce projet`);
    assert.equal((await qui.moussa.archive('POST', `${G}/importer`, archive, { origin: 'https://ailleurs.exemple' })).status, 403);
    const avant = source('gestion-salles', 'modules/reservations/domain.json');

    // Le contrôle dit ce que contient le fichier et ce qui changerait, sans rien créer ni prendre la main.
    await qui.moussa.appeler('POST', `${G}/main`, { action: 'rendre' });
    const projets = readdirSync(join(banc.donnees, 'projets'));
    const controle = await qui.moussa.archive('POST', `${G}/controler`, archive);
    assert.equal(controle.status, 200, JSON.stringify(controle.corps));
    assert.match(controle.corps.changements.map((c) => c.resume).join('\n'), /Salle de réunion/);
    assert.ok(!/implémentation/i.test(JSON.stringify(controle.corps.changements)), 'le code du projet reste');
    assert.deepEqual((await qui.moussa.archive('POST', `${G}/controler`, identique)).corps.changements, []);
    const { contenu } = (await qui.awa.archive('POST', '/studio/projets/controler', archive)).corps;
    assert.equal(contenu.libelle, 'Gestion des salles');
    assert.match(contenu.version.date, /^\d{4}-/);
    assert.ok(contenu.entites && contenu.ecrans && contenu.roles && contenu.partages.length === 2);
    assert.equal((await qui.awa.archive('POST', `${G}/controler`, archive)).status, 403);
    assert.equal((await qui.paul.archive('POST', `${G}/controler`, archive)).status, 404);
    assert.equal((await qui.moussa.appeler('GET', `${G}/main`)).corps.main, null);
    assert.equal((await qui.moussa.appeler('GET', `${P}/api/brouillon`)).corps.ouvert, null);
    assert.deepEqual(readdirSync(join(banc.donnees, 'projets')), projets);

    const brouillon = await qui.moussa.archive('POST', `${G}/importer`, archive);
    assert.equal(brouillon.status, 201, JSON.stringify(brouillon.corps));
    assert.match(brouillon.corps.changements.join('\n'), /Salle de réunion/);
    assert.equal(source('gestion-salles', 'modules/reservations/domain.json'), avant);
    assert.ok(existsSync(join(banc.donnees, 'projets/gestion-salles/.defar/brouillon/projet/modules/reservations/implementations')), 'le code du projet reste');
    assert.equal((await qui.moussa.archive('POST', `${G}/controler`, archive)).corps.code, 'brouillon-ouvert');
    await qui.moussa.appeler('POST', `${P}/api/brouillon/abandonner`);
    await qui.moussa.appeler('POST', `${G}/main`, { action: 'rendre' });

    const neuf = await qui.awa.archive('POST', '/studio/projets/importer?libelle=Salles%20import%C3%A9es', archive);
    assert.equal(neuf.status, 201, JSON.stringify(neuf.corps));
    assert.deepEqual([neuf.corps.id, neuf.corps.droit], ['salles-importees', 'responsable']);
    const { versions } = (await qui.awa.appeler('GET', '/studio/projets/salles-importees/versions')).corps;
    assert.deepEqual(versions, [], 'jamais publié : son contenu est dans un premier brouillon');
    const projet = (await qui.awa.appeler('GET', '/p/salles-importees/api/projet')).corps;
    assert.deepEqual([projet.app.nom, projet.app.label, projet.validation.erreurs], ['salles-importees', 'Salles importées', 0]);
    assert.equal((await qui.awa.appeler('GET', '/studio/projets/salles-importees')).corps.depart, 'importe');
    assert.equal((await qui.awa.archive('POST', '/studio/projets/importer?libelle=X', Buffer.alloc(51 * 1024 * 1024))).status, 413);
    assert.ok(!existsSync(join(banc.donnees, 'projets/x')));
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

  test('le bon de livraison se signe au nom de la personne connectée, jamais d\'un nom saisi', async () => {
    assert.equal((await qui.awa.appeler('POST', `${P}/api/bon/fabriquer`, {})).status, 202);
    let etat;
    do { await new Promise((f) => { setTimeout(f, 200); }); etat = (await qui.awa.appeler('GET', `${P}/api/bon`)).corps; } while (etat.enCours);
    for (const r of etat.bon.groupes.flatMap((g) => g.reserves)) assert.equal((await qui.awa.appeler('POST', `${P}/api/bon/reserves`, { bon: etat.bon.id, reserve: r.id, lue: true })).status, 200);
    const r = await qui.awa.appeler('POST', `${P}/api/bon/signer`, { bon: etat.bon.id, role: 'analyste', nom: 'Une Autre Personne' });
    assert.equal(r.status, 200, r.texte);
    const { signe } = r.corps.bon.signatures.find((s) => s.role === 'analyste');
    assert.ok(signe.nom && signe.nom !== 'Une Autre Personne');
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
  test('un projet neuf : jamais publié, un premier brouillon et la main ; puis un modèle de départ, valide, copié sans lien', async () => {
    const { corps: vide } = await qui.awa.appeler('GET', '/studio/projets/conges-annuels');
    assert.deepEqual([vide.droit, vide.depart, vide.version, vide.main?.nom], ['responsable', 'vide', null, 'Awa Exemple']);
    assert.equal((await qui.awa.appeler('GET', '/p/conges-annuels/api/brouillon')).corps.ouvert.nom, 'Premier brouillon');
    assert.equal((await qui.awa.appeler('GET', '/p/conges-annuels/api/projet')).corps.validation.erreurs, 0, 'un projet vide a déjà un module et un rôle : aucune erreur à corriger');
    assert.deepEqual((await qui.awa.appeler('GET', '/studio/projets/conges-annuels/versions')).corps.versions, []);
    assert.equal((await qui.awa.appeler('GET', '/studio/projets/conges-annuels/archive')).status, 404, 'rien à exporter avant une version');
    for (const [modele, objet] of [['demande-a-valider', 'Demande'], ['registre-a-tenir', 'Element']]) {
      const r = await qui.awa.appeler('POST', '/studio/projets', { libelle: `Suivi ${modele}`, depart: 'modele', modele });
      assert.equal(r.status, 201, r.texte);
      const { corps } = await qui.awa.appeler('GET', `/p/${r.corps.id}/api/projet`);
      assert.deepEqual([corps.app.label, corps.app.nom, corps.validation.erreurs, corps.brouillon.etapes], [`Suivi ${modele}`, r.corps.id, 0, 1]);
      assert.match((await qui.awa.appeler('GET', `/p/${r.corps.id}/api/modele/index`)).texte, new RegExp(`"${objet}"`));
    }
    const publiee = await qui.awa.appeler('POST', '/p/suivi-demande-a-valider/api/brouillon/publier', { phrase: 'Première version' });
    assert.equal(publiee.status, 200, publiee.texte);
    assert.deepEqual((await qui.awa.appeler('GET', '/studio/projets/suivi-demande-a-valider/versions')).corps.versions.map((v) => [v.numero, v.phrase, v.par.nom]), [[1, 'Première version', 'Awa Exemple']]);
    for (const x of [{ depart: 'autre' }, { depart: 'modele' }, { depart: 'modele', modele: '../..' }, { depart: 'modele', modele: 'constructor' }]) assert.equal((await qui.awa.appeler('POST', '/studio/projets', { libelle: 'Refusé', ...x })).status, 400);
  });
  test('l\'accueil : ce que chacun peut voir, et la page où il était', async () => {
    const page = async (n) => (await qui[n].appeler('GET', '/')).texte;
    const awa = await page('awa');
    assert.match(awa, /Premier brouillon<\/span><span class="cap">vous modifiez/);
    assert.match(awa, /Jamais publié/);
    assert.match(awa, /par vous<\/span><span class="cap">Première version/, 'une publication se voit aussitôt');
    assert.doesNotMatch(awa, /Reprendre où vous en étiez/);
    const position = (n, projet, corps) => qui[n].appeler('POST', `/studio/projets/${projet}/position`, corps);
    assert.equal((await position('moussa', 'conges-annuels', { ancre: '#/', ou: 'x' })).status, 404, 'pas la page d\'un projet dont on n\'est pas membre');
    assert.equal((await position('awa', 'conges-annuels', { ancre: '#/besoin"><script>', ou: '<b>Besoin</b>' })).status, 200);
    const apres = await page('awa');
    assert.match(apres, /Reprendre où vous en étiez/);
    assert.match(apres, /&lt;b&gt;Besoin&lt;\/b&gt;/);
    assert.match(apres, /href="\/p\/conges-annuels\/" aria-label="Reprendre Congés annuels"/, 'une ancre douteuse est oubliée');
    assert.match(await page('oumar'), /Aucun projet pour l'instant/);
    assert.doesNotMatch(await page('oumar'), /Congés annuels/);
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
    assert.equal(meta.entetes.get('x-frame-options'), 'SAMEORIGIN');
    const page0 = await qui.fatou.aller(`${banc.config.adresseEssai}/__essai`);
    assert.equal(page0.entetes.get('x-frame-options'), 'DENY');
    assert.match(page0.texte, /Essai de .+données fictives/s);
    const [cookiesStudio, cookiesEssai] = [banc.config.adresse, banc.config.adresseEssai].map((a) => qui.fatou.cookies.get(new URL(a).host));
    assert.deepEqual([[...cookiesStudio.keys()], [...cookiesEssai.keys()]], [['defar-studio'], ['defar-essai']]);

    const m = await qui.fatou.appeler('POST', `${P}/api/maquettes`);
    assert.equal(m.status, 200, m.texte);
    const page = await qui.fatou.aller(m.corps.url, { suivre: true });
    assert.equal(page.status, 200);
    assert.match(page.texte, /<html/);
  });

  test('un essai par personne : chacun ses données, les quitter n\'arrête que le sien', async () => {
    const E = banc.config.adresseEssai;
    const heure = async (n) => (await n.aller(`${E}/api/essai/horloge`)).corps?.instant;
    for (const n of [qui.fatou, qui.moussa]) {
      const r = await n.appeler('POST', `${P}/api/essayer`);
      assert.equal(r.status, 200, r.texte);
      assert.equal((await n.aller(r.corps.url, { suivre: true })).status, 200);
    }
    const depart = await heure(qui.fatou);
    assert.equal((await qui.fatou.aller(`${E}/api/essai/horloge`, { methode: 'POST', corps: { advance: 'P1D' } })).status, 200);
    assert.notEqual(await heure(qui.fatou), depart);
    assert.equal(await heure(qui.moussa), depart, 'l\'essai de Moussa n\'a pas bougé');
    // L'en-tête qui nomme la personne ne se pose pas de l'extérieur.
    assert.notEqual((await qui.fatou.aller(`${E}/api/essai/horloge`, { entetes: { 'x-defar-acteur': Buffer.from(JSON.stringify({ id: banc.idDe('moussa'), nom: 'x' })).toString('base64url') } })).corps.instant, depart);
    await qui.fatou.aller(`${E}/api/essai/reinitialiser`, { methode: 'POST', corps: {} });
    assert.equal(await heure(qui.fatou), depart);

    assert.equal((await qui.fatou.aller(`${E}/__essai/quitter`, { methode: 'POST', entetes: { origin: 'https://ailleurs.exemple' } })).status, 403);
    const fin = await qui.fatou.aller(`${E}/__essai/quitter`, { methode: 'POST', entetes: { origin: E } });
    assert.deepEqual(fin.corps, { projet: `${banc.config.adresse}${P}/` });
    assert.equal((await qui.fatou.aller(`${E}/__essai`)).status, 403);
    assert.equal(await heure(qui.moussa), depart);
  });

  test('le journal dit qui a fait quoi, sans contenu saisi', () => {
    const lignes = readFileSync(banc.registre.journalFichier, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    for (const acte of ['connexion', 'projet-cree', 'membre-defini', 'membre-retire', 'main-prise', 'main-reprise', 'publication', 'version-reprise', 'export', 'import', 'personne-ecartee']) assert.ok(lignes.some((l) => l.acte === acte), acte);
    assert.equal(lignes.find((l) => l.acte === 'publication').par.nom, 'Moussa Exemple');
    assert.ok(!JSON.stringify(lignes).includes('Étage'));
  });
});

describe('Studio Web : versions et arrêts brutaux', () => {
  let donnees;
  let r;
  const par = { id: 'uaaaaaaaaaaaa', nom: 'Awa <Exemple>' };
  const fichier = () => join(donnees, 'projets/p/app.json');
  before(() => {
    donnees = mkdtempSync(join(tmpdir(), 'defar-test-revisions-'));
    mkdirSync(join(donnees, 'projets/p/.defar'), { recursive: true });
    mkdirSync(join(donnees, 'studio'), { recursive: true });
    writeFileSync(join(donnees, 'projets/p/.defar/secret.json'), '{}');
    writeFileSync(fichier(), '{"v":1}');
    r = creerRevisions({ donnees, dossierDuProjet: (p) => join(donnees, 'projets', p) });
  });
  after(() => rmSync(donnees, { recursive: true, force: true }));

  test('interrompue après l\'écriture, la publication est terminée avec son auteur ; avant, elle n\'a pas eu lieu', async () => {
    await assert.rejects(r.publier('p', { par, phrase: 'Coupée après' }, async () => { writeFileSync(fichier(), '{"v":2}'); throw new Error('arrêt'); }));
    assert.equal((await r.lister('p')).length, 1);
    assert.equal(await r.terminer('p'), true);
    assert.equal(await r.terminer('p'), null);
    let v = await r.lister('p');
    assert.deepEqual([v[0].phrase, v[0].par], ['Coupée après', { id: par.id, nom: 'Awa  Exemple' }]);
    await assert.rejects(r.publier('p', { par, phrase: 'Coupée avant' }, async () => { throw new Error('arrêt'); }));
    assert.equal(await r.terminer('p'), false);
    assert.equal((await r.lister('p')).length, 2);

    // Un changement fait hors du studio n'est pas attribué à la personne qui publie ensuite.
    writeFileSync(fichier(), '{"v":3}');
    assert.equal(await r.publier('p', { par, phrase: 'Quatre' }, async () => writeFileSync(fichier(), '{"v":4}')), true);
    v = await r.lister('p');
    assert.deepEqual(v.map((x) => [x.numero, x.phrase]), [[4, 'Quatre'], [3, 'Modifications faites hors du studio'], [2, 'Coupée après'], [1, 'Version de départ']]);
    await r.avecContenu('p', v[2].id, (d) => {
      assert.equal(readFileSync(join(d, 'app.json'), 'utf8'), '{"v":2}');
      assert.ok(!existsSync(join(d, '.defar')), 'l\'atelier n\'entre pas dans une version');
    });
  });

  test('les crochets du dépôt ne s\'exécutent pas', async () => {
    const crochets = join(donnees, 'projets/p/.git/hooks');
    mkdirSync(crochets, { recursive: true });
    writeFileSync(join(crochets, 'post-commit'), `#!/bin/sh\ntouch ${join(donnees, 'execute')}\n`, { mode: 0o755 });
    await r.publier('p', { par, phrase: 'Cinq' }, async () => writeFileSync(fichier(), '{"v":5}'));
    assert.equal((await r.lister('p'))[0].phrase, 'Cinq');
    assert.ok(!existsSync(join(donnees, 'execute')));
  });
});

describe('Studio Web : isolement des projets', () => {
  let banc;
  before(async () => { banc = await ouvrirBanc({ limites: { requete: 4000, projetsOuverts: 2 } }); banc.admettre('awa'); });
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
  const banc = await ouvrirBanc({ wf, comptes: true });
  const navigateur = await chromium.launch();
  try {
    banc.admettre('awa');
    await banc.installer('gestion-salles', { awa: 'responsable' });
    const page = await navigateur.newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) erreurs.push(`${r.status()} ${r.url()}`); });
    const { secret } = creerComptes(banc.config).inviter(banc.idDe('awa'));
    await page.goto(`${banc.config.adresse}/invitation?jeton=${secret}`);
    for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
    await page.getByRole('button', { name: 'Enregistrer et entrer' }).click();
    await page.getByRole('heading', { name: 'Mes projets' }).waitFor();
    // Sur la page de connexion du studio, avec un autre navigateur : le formulaire part et revient au projet demandé.
    const autre = await (await navigateur.newContext()).newPage();
    await autre.goto(`${banc.config.adresse}${P}/`);
    await autre.getByLabel('Identifiant').fill('awa@exemple.test');
    await autre.getByLabel('Mot de passe').fill('trois baobabs au bord');
    await autre.getByRole('button', { name: 'Se connecter' }).click();
    await autre.waitForURL(`**${P}/`);
    await autre.close();
    await page.getByRole('link', { name: 'Reprendre gestion-salles' }).click();
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
    assert.match(page.url(), /\/p\/gestion-salles\/$/);
    await page.goto(`${banc.config.adresse}${P}/#/modele/objets/reservations/Salle`);
    await page.getByText('Salle', { exact: true }).first().waitFor();
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});

test('Studio Web dans un navigateur : session expirée pendant une saisie, et trop d\'essais', { skip: !exige && (!wf || !chromium) && 'wf ou Playwright absent' }, async () => {
  assert.ok(wf && chromium, 'wf et Playwright sont exigés');
  const banc = await ouvrirBanc({ wf, comptes: true });
  const navigateur = await chromium.launch();
  try {
    banc.admettre('awa');
    await banc.installer('gestion-salles', { awa: 'responsable' });
    const contexte = await navigateur.newContext();
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    const { secret } = creerComptes(banc.config).inviter(banc.idDe('awa'));
    const phrase = 'trois baobabs au bord';
    await page.goto(`${banc.config.adresse}/invitation?jeton=${secret}`);
    for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill(phrase);
    await page.getByRole('button', { name: 'Enregistrer et entrer' }).click();
    const fiche = `${banc.config.adresse}${P}/#/modele/objets/reservations/Salle`;
    await page.goto(fiche);
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
    const champ = page.locator('[data-modele-detail] textarea').first();

    // La session disparaît pendant la saisie : l'enregistrement attend, le texte reste, puis part après la connexion.
    await contexte.clearCookies();
    await champ.fill('Salle de réunion du siège, avec écran.');
    await champ.blur();
    await page.getByRole('heading', { name: 'Votre session a expiré' }).waitFor();
    assert.equal(await champ.inputValue(), 'Salle de réunion du siège, avec écran.');
    await page.getByLabel('Mot de passe de awa@exemple.test').fill('faux');
    await page.getByRole('button', { name: 'Se reconnecter' }).click();
    await page.getByText('Mot de passe incorrect.').waitFor();
    await page.getByLabel('Mot de passe de awa@exemple.test').fill(phrase);
    const enregistree = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.status() === 200);
    await page.getByRole('button', { name: 'Se reconnecter' }).click();
    await page.getByText('Vous êtes reconnecté.').waitFor();
    await enregistree;
    assert.equal(await champ.inputValue(), 'Salle de réunion du siège, avec écran.');
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');

    // Page rechargée sans session : la page de connexion dit où l'on revient, et y revient.
    await contexte.addCookies([{ name: 'defar-studio', value: 'perime', url: banc.config.adresse }]);
    await page.reload();
    await page.getByText(/vous reviendrez à .+ › Objets gérés › Salle\./).waitFor();
    assert.equal(await page.getByLabel('Identifiant').inputValue(), 'awa@exemple.test');
    await page.getByLabel('Mot de passe').fill(phrase);
    await page.getByRole('button', { name: 'Se reconnecter' }).click();
    await page.waitForURL(fiche);
    await page.locator('[data-titre-fiche]').filter({ hasText: 'Salle' }).waitFor();

    // Trop d'essais : l'heure du prochain, puis les champs rendus à cette heure, sans recharger.
    const autre = await (await navigateur.newContext()).newPage();
    await autre.clock.install();
    await autre.goto(`${banc.config.adresse}/connexion`);
    await autre.getByLabel('Identifiant').fill('inconnu@exemple.test');
    for (let i = 0; i < 5; i += 1) { await autre.getByLabel('Mot de passe').fill('faux'); await Promise.all([autre.waitForNavigation(), autre.getByRole('button', { name: 'Se connecter' }).click()]); }
    await autre.getByText(/Vous pourrez réessayer à \d+ h \d\d, dans 1 minute\./).waitFor();
    assert.equal(await autre.getByRole('button', { name: 'Se connecter' }).isDisabled(), true);
    await autre.clock.fastForward(61000);
    await autre.getByText('Vous pouvez réessayer.').waitFor();
    assert.deepEqual([await autre.getByRole('button', { name: 'Se connecter' }).isDisabled(), await autre.getByLabel('Mot de passe').isEditable()], [false, true]);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});

test('Studio Web dans un navigateur : créer un projet, par où commencer, y revenir par l\'accueil', { skip: !exige && (!wf || !chromium) && 'wf ou Playwright absent' }, async () => {
  assert.ok(wf && chromium, 'wf et Playwright sont exigés');
  const banc = await ouvrirBanc({ wf, comptes: true });
  const navigateur = await chromium.launch();
  try {
    banc.admettre('awa');
    const page = await navigateur.newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|400/.test(m.text())) erreurs.push(m.text()); });
    const { secret } = creerComptes(banc.config).inviter(banc.idDe('awa'));
    await page.goto(`${banc.config.adresse}/invitation?jeton=${secret}`);
    for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
    await page.getByRole('button', { name: 'Enregistrer et entrer' }).click();

    // Sans projet, puis sans nom : le message est sous le champ, qui a le curseur.
    await page.getByRole('link', { name: 'Créer un projet' }).click();
    assert.equal(await page.getByRole('radio', { name: /Demande à valider/ }).isVisible(), false);
    await page.getByRole('radio', { name: /À partir d'un modèle de départ/ }).check();
    await page.getByRole('radio', { name: /Demande à valider/ }).check();
    await page.getByRole('button', { name: 'Créer le projet' }).click();
    await page.getByText('Donnez un nom au projet pour continuer.').waitFor();
    await page.locator('#nom:focus').waitFor(); // le navigateur donne le curseur un instant après l'affichage
    assert.equal(await page.getByRole('radio', { name: /Demande à valider/ }).isChecked(), true, 'le choix est gardé');
    await page.getByLabel('Nom du projet').fill('Demandes de matériel');
    await page.getByRole('button', { name: 'Créer le projet' }).click();
    await page.waitForURL('**/p/demandes-de-materiel/');
    await page.getByRole('heading', { name: 'Par où commencer' }).waitFor();
    await page.getByRole('link', { name: /Relire les objets gérés/ }).click();
    await page.getByRole('link', { name: 'Demande', exact: true }).first().click();
    await page.locator('[data-titre-fiche]').filter({ hasText: 'Demande' }).waitFor();

    // L'accueil : un seul projet, repris à la page quittée ; puis deux, avec la recherche.
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
    await page.goto(`${banc.config.adresse}/`);
    await page.getByRole('heading', { name: 'Votre projet' }).waitFor();
    for (let i = 0; i < 20 && !await page.getByText('Objets gérés › Demande').count(); i += 1) await page.reload();
    await page.getByText('Vous avez la main.').waitFor();
    await page.getByRole('link', { name: 'Reprendre Demandes de matériel' }).click();
    await page.waitForURL(/demandes-de-materiel\/#\/modele\/objets\//);
    await page.goto(`${banc.config.adresse}/nouveau`);
    await page.getByLabel('Nom du projet').fill('Annuaire');
    await page.getByRole('button', { name: 'Créer le projet' }).click();
    await page.getByRole('link', { name: /Écrire le besoin/ }).waitFor();
    await page.goto(`${banc.config.adresse}/`);
    await page.getByLabel('Rechercher un projet').fill('MATERIEL');
    await page.getByText('1 projet sur 2').waitFor();
    assert.equal(await page.getByRole('row').count(), 2);
    await page.getByLabel('Rechercher un projet').fill('zzz');
    await page.getByRole('button', { name: 'Tout montrer' }).click();
    await page.getByText('2 projets').waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'aucun défilement en largeur sur un téléphone');
    await page.getByLabel('Compte de').click();
    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await page.getByRole('button', { name: 'Se connecter' }).waitFor();
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
