// Studio Web : fabriquer une version publiée et la télécharger (docs/conception-telechargement.md). La fabrique est la
// vraie, son travailleur est remplacé (tests/studio-web/travailleur-d-essai.js) : rien n'est construit.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerFabrique } from '../src/studio-web/fabrique.js';
import { ouvrirBanc } from './studio-web/banc.js';

const travailleur = fileURLToPath(new URL('./studio-web/travailleur-d-essai.js', import.meta.url));

describe('Studio Web : fabriquer et télécharger', () => {
  let banc; let racine; let fabrique; let awa; let binta; let modou; let P; let F;
  const consigne = (nom, posee) => { const f = join(racine, 'consignes', nom); if (posee) writeFileSync(f, ''); else rmSync(f, { force: true }); };
  const lancer = () => { fabrique = creerFabrique({ racine, travailleur, grappe: false, pas: 50 }); };
  const voir = async (n = awa) => (await n.appeler('GET', F)).corps;
  const jusqua = async (f, quoi) => {
    for (let i = 0; i < 300; i += 1) { const v = await voir(); if (f(v)) return v; await new Promise((ok) => { setTimeout(ok, 100); }); }
    return assert.fail(`${quoi} : ${JSON.stringify(await voir())}`);
  };
  const finie = () => jusqua((v) => v.resultat && !v.demande, 'fabrication non finie');
  const publier = async (libelle) => {
    const p = await awa.appeler('POST', `/p/${P}/api/propositions`, { demande: libelle, resume: libelle, operations: [{ op: 'remplacer', fichier: 'app.json', chemin: '/label', valeur: libelle, pourquoi: 'essai' }] });
    assert.equal(p.status, 201, p.texte);
    const a = await awa.appeler('POST', `/p/${P}/api/propositions/${p.corps.id}/accepter`, { indices: [0], brouillon: true, version: p.corps.version });
    assert.equal(a.status, 200, a.texte);
    const r = await awa.appeler('POST', `/p/${P}/api/brouillon/publier`, { phrase: libelle });
    assert.equal(r.status, 200, r.texte);
  };

  before(async () => {
    racine = mkdtempSync(join(tmpdir(), 'defar-test-fabrique-'));
    mkdirSync(join(racine, 'consignes'));
    banc = await ouvrirBanc({ fabrique: racine });
    banc.admettre('awa', 'binta', 'modou');
    [awa, binta, modou] = [await banc.connecter('awa'), await banc.connecter('binta'), await banc.connecter('modou')];
    P = await banc.installer('gestion-salles', { awa: 'responsable', binta: 'lecteur' });
    F = `/studio/projets/${P}/fabrication`;
  });
  after(async () => { await fabrique?.fermer(); await banc.fermer(); rmSync(racine, { recursive: true, force: true }); });

  test('sans fabrique, la page le dit et rien n\'est demandé', async () => {
    await awa.appeler('GET', `/studio/projets/${P}/versions`);
    const v = await voir();
    assert.deepEqual([v.enMarche, v.demande, v.resultat, v.enService], [false, null, null, null]);
    assert.equal(v.publiee.phrase, 'Version de départ');
    const r = await awa.appeler('POST', F, { version: '1.0.0' });
    assert.deepEqual([r.status, r.corps.code], [503, 'fabrique-arretee']);
  });

  test('un responsable fabrique ; tout membre suit et télécharge, un étranger ne voit rien', async () => {
    lancer();
    consigne('lent', true);
    assert.equal((await binta.appeler('POST', F, { version: '1.0.0' })).status, 403);
    assert.equal((await modou.appeler('GET', F)).status, 404);
    assert.equal((await awa.appeler('POST', F, { version: '1.0' })).corps.code, 'version-invalide');
    const r = await awa.appeler('POST', F, { version: '1.0.0' });
    assert.equal(r.status, 200, r.texte);
    assert.equal(r.corps.demande.version, '1.0.0');
    assert.equal((await awa.appeler('GET', `/studio/projets/${P}/main`)).corps.main, null, 'la main est rendue');
    assert.equal((await awa.appeler('POST', F, { version: '1.0.0' })).corps.code, 'fabrication-en-cours');
    const enCours = await jusqua((v) => v.demande?.etapes[1].etat === 'reussi', 'suivi');
    assert.deepEqual(enCours.demande.etapes.map((e) => e.court), ['Modèle', 'Scénarios', 'Assemblage', 'Application', 'Contrôles', 'Règles', 'Paquet']);
    consigne('lent', false);
    const { resultat } = await finie();
    assert.deepEqual([resultat.etat, resultat.nom, resultat.present, resultat.contenu.phrase], ['prete', 'gestion-salles-1.0.0.zip', true, 'Version de départ']);
    assert.ok(resultat.etapes.every((e) => ['reussi', 'reserve'].includes(e.etat)), JSON.stringify(resultat.etapes));
    const f = await binta.archive('GET', `${F}/fichier?version=1.0.0`);
    assert.deepEqual([f.status, f.octets.toString(), f.entetes.get('content-disposition')], [200, 'application 1.0.0', 'attachment; filename="gestion-salles-1.0.0.zip"']);
    assert.equal((await modou.archive('GET', `${F}/fichier?version=1.0.0`)).status, 404);
    assert.equal((await binta.archive('GET', `${F}/fichier?version=9.9.9`)).status, 404);
    // Le bon est celui du projet, pour la cible de production.
    const { bon } = (await awa.appeler('GET', `/p/${P}/api/bon`)).corps;
    assert.deepEqual([bon.id, bon.cible, bon.reference, bon.perime], [resultat.id, 'spring-react', false, null]);
  });

  test('avec une fabrique, préparer et rouvrir une version ne se font plus à part', async () => {
    for (const x of ['preparer', 'rouvrir']) assert.equal((await awa.appeler('POST', `/p/${P}/api/mise-a-jour/${x}`, { version: '1.0.0' })).status, 404);
  });

  test('arrêtée, une fabrication ne laisse rien ; la fabrique est libre pour la suivante', async () => {
    consigne('lent', true);
    await awa.appeler('POST', F, { version: '1.0.0' });
    await jusqua((v) => v.demande?.etat === 'en-cours', 'départ');
    assert.equal((await binta.appeler('POST', `${F}/arreter`)).status, 403);
    const r = await awa.appeler('POST', `${F}/arreter`);
    assert.deepEqual([r.corps.demande, r.corps.resultat], [null, null]);
    assert.equal((await awa.appeler('POST', `${F}/arreter`)).corps.code, 'sans-fabrication');
    consigne('lent', false);
    assert.equal((await awa.appeler('POST', F, { version: '1.0.0' })).status, 200);
    assert.equal((await finie()).resultat.etat, 'prete');
  });

  test('une fabrique arrêtée puis relancée reprend la demande, et le studio retrouve la sienne', async () => {
    consigne('lent', true);
    await awa.appeler('POST', F, { version: '1.0.0' });
    await jusqua((v) => v.demande?.etat === 'en-cours', 'départ');
    await fabrique.fermer();
    await banc.couper();
    consigne('lent', false);
    lancer();
    await banc.relancer();
    awa = await banc.connecter('awa');
    binta = await banc.connecter('binta');
    assert.equal((await finie()).resultat.etat, 'prete');
  });

  test('un échec se dit, et ne donne aucun fichier', async () => {
    consigne('panne', true);
    await awa.appeler('POST', F, { version: '1.0.0' });
    const { resultat } = await finie();
    assert.deepEqual([resultat.etat, resultat.message, resultat.present], ['echec', 'la fabrication s\'est interrompue', false]);
    assert.equal((await awa.archive('GET', `${F}/fichier?version=1.0.0`)).status, 404);
    consigne('panne', false);
  });

  test('en service, la version ne change plus et la suivante part de l\'historique de sa base', async () => {
    await awa.appeler('POST', F, { version: '1.0.0' });
    await finie();
    assert.equal((await binta.appeler('POST', `${F}/en-service`, { version: '1.0.0' })).status, 403);
    assert.equal((await awa.appeler('POST', `${F}/en-service`, { version: '2.0.0' })).corps.code, 'version-inconnue');
    const r = await awa.appeler('POST', `${F}/en-service`, { version: '1.0.0' });
    assert.equal(r.status, 200, r.texte);
    assert.deepEqual([r.corps.resultat, r.corps.enService.version, r.corps.enService.present, r.corps.enService.declaree.par.nom], [null, '1.0.0', true, 'Awa Exemple']);
    const archive = join(banc.registre.dossierDuProjet(P), 'releases/1.0.0');
    assert.deepEqual(readdirSync(join(archive, 'migrations')).sort(), ['V1.modele.json', 'V1__initiale.sql']);
    assert.equal(JSON.parse(readFileSync(join(archive, 'release.json'))).status, 'inService');
    const m = (await awa.appeler('GET', `/p/${P}/api/mise-a-jour`)).corps;
    assert.deepEqual([m.enService.version, m.inchange, m.preparee], ['1.0.0', true, null]);
    assert.equal((await awa.appeler('POST', F, { version: '1.0.0' })).corps.code, 'version-deja-en-service');

    await publier('Salles et équipements');
    const refus = await awa.appeler('POST', F, { version: '1.0.0' });
    assert.equal(refus.status, 409, refus.texte);
    assert.equal((await awa.appeler('POST', F, { version: '1.1.0' })).status, 200);
    const { resultat, enService } = await finie();
    assert.deepEqual([resultat.etat, resultat.contenu.phrase, enService.present], ['prete', 'Salles et équipements', true]);
    assert.deepEqual(readdirSync(join(racine, 'resultats', resultat.id, 'migrations')).filter((f) => f.endsWith('.sql')).sort(), ['V1__initiale.sql', 'V2__version.sql']);
    assert.equal((await awa.archive('GET', `${F}/fichier?version=1.0.0`)).status, 200, 'la version en service se télécharge encore');
    // Une mise à jour se déclare après son essai sur une copie des données.
    assert.equal((await awa.appeler('POST', `${F}/en-service`, { version: '1.1.0' })).corps.code, 'repetition-manquante');
    assert.equal((await voir()).resultat.present, true);
  });

  test('le journal garde qui a fabriqué, téléchargé et déclaré', () => {
    const actes = readFileSync(banc.registre.journalFichier, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((a) => a.projet === P).map((a) => a.acte);
    for (const a of ['fabrication', 'fabrication-arretee', 'telechargement', 'mise-en-service']) assert.ok(actes.includes(a), a);
    assert.equal(existsSync(join(racine, 'travail')), false);
  });
});
