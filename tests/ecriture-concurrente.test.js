// Écriture commune entre processus (docs/conception-edition-directe.md, décision 15, sections 11 et 19) : verrou
// .defar/ecriture.verrou, journal d'intention .defar/ecriture.intention, règle des suppressions par chemin. Chaque cas
// joue deux processus Node sur une copie de gestion-salles : le processus du test et un écrivain lancé à part
// (tests/ecriture-concurrente/ecrivain.js).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs, { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession } from '../src/assistant/outils.js';
import { brouillonOuvert, dossierBrouillon } from '../src/assistant/brouillon.js';
import { clonerEspace, ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { cheminsEcriture, ErreurEcriture, reprendreVerrou, sousVerrou, transaction } from '../src/ecriture.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const EXEMPLE = join(racine, 'examples/gestion-salles');
const CATALOGUE = join(racine, 'examples/catalogue');
const ECRIVAIN = join(racine, 'tests/ecriture-concurrente/ecrivain.js');
const M = 'reservations';
const DOMAINE = `modules/${M}/domain.json`;
const ECRAN = `modules/${M}/features/gerer-salles/screens/type-salle-list.json`;
const FEATURE = `modules/${M}/features/gerer-salles/feature.json`;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-ecriture-')); });
const enfants = new Set();
after(() => {
  for (const e of enfants) e.kill('SIGKILL');
  rmSync(temporaire, { recursive: true, force: true });
});
let n = 0;
const copie = () => {
  n += 1;
  const dossier = join(temporaire, `projet-${n}`);
  cpSync(EXEMPLE, dossier, { recursive: true });
  return dossier;
};

/**
 * Lance l'écrivain à part. Rend { enfant, lignes, attendre(predicat), fin } : `lignes`, les objets JSON déjà lus ;
 * `fin`, une promesse de { code, signal, resultat } (resultat : la dernière ligne JSON).
 */
function lancer(args, { env = {} } = {}) {
  const enfant = spawn(process.execPath, [ECRIVAIN, ...args], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  enfants.add(enfant);
  enfant.on('close', () => enfants.delete(enfant));
  const lignes = [];
  const attentes = [];
  let tampon = '';
  let erreurs = '';
  enfant.stdout.on('data', (d) => {
    tampon += d;
    let i;
    while ((i = tampon.indexOf('\n')) >= 0) {
      const ligne = tampon.slice(0, i).trim();
      tampon = tampon.slice(i + 1);
      if (!ligne) continue;
      try { lignes.push(JSON.parse(ligne)); } catch { continue; }
      for (const a of [...attentes]) if (a.predicat(lignes.at(-1))) { attentes.splice(attentes.indexOf(a), 1); a.ok(lignes.at(-1)); }
    }
  });
  enfant.stderr.on('data', (d) => { erreurs += d; });
  const fin = new Promise((ok) => enfant.on('close', (code, signal) => ok({ code, signal, resultat: lignes.at(-1) ?? null, erreurs })));
  const attendre = (predicat) => {
    const deja = lignes.find(predicat);
    return deja ? Promise.resolve(deja) : new Promise((ok, ko) => {
      attentes.push({ predicat, ok });
      fin.then((f) => ko(new Error(`l'écrivain s'est arrêté sans la ligne attendue : ${JSON.stringify(f)}`)));
    });
  };
  return { enfant, lignes, attendre, fin, go: () => enfant.stdin.write('go\n') };
}

/** Session du test, avec registre, ses types chargés. */
async function session(dossier) {
  const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  await s.types();
  return s;
}
const ajouterAttribut = (nom) => ({ demande: `Ajouter ${nom}`, perimetre: [{ module: M, entite: 'Salle' }], operations: [{ op: 'ajouterAttribut', module: M, entite: 'Salle', attribut: nom, definition: { type: 'text', label: nom }, pourquoi: 'essai' }] });
const lireJson = (dossier, rel) => JSON.parse(readFileSync(join(dossier, rel), 'utf8'));
const contenus = (dossier) => Object.fromEntries([...ouvrirEspace(dossier).fichiers].map(([f, d]) => [f, JSON.stringify(d)]));
/** Fichiers restants de l'écriture commune (verrou, intention, verrous repris ou en attente) et temporaires. */
function restes(dossier) {
  const trouves = [];
  const parcourir = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name.includes('.defar-tmp-') || /^ecriture\./.test(e.name)) trouves.push(join(d, e.name).slice(dossier.length + 1));
      else if (e.isDirectory()) parcourir(join(d, e.name));
    }
  };
  parcourir(dossier);
  return trouves;
}
/** Numéro d'un processus qui n'existe plus. */
async function processusMort() {
  const e = spawn(process.execPath, ['-e', '']);
  await new Promise((ok) => e.on('close', ok));
  return e.pid;
}
function poserVerrouAbandonne(dossier, pid) {
  const { dossier: d, verrou } = cheminsEcriture(dossier);
  mkdirSync(d, { recursive: true });
  writeFileSync(verrou, `${JSON.stringify({ jeton: 'abandonne', pid, machine: hostname(), date: new Date().toISOString(), ecrivain: 'studio' })}\n`);
}

describe('écriture concurrente entre deux processus', () => {
  test('deux acceptations simultanées : la seconde est refusée, jamais deux « acceptée » avec une écriture perdue', async () => {
    const dossier = copie();
    const s = await session(dossier);
    const ids = [(await s.proposer(ajouterAttribut('noteA'))).id, (await s.proposer(ajouterAttribut('noteB'))).id];
    const ecrivains = ids.map((id) => lancer(['accepter', dossier, CATALOGUE, id]));
    await Promise.all(ecrivains.map((e) => e.attendre((l) => l.pret)));
    for (const e of ecrivains) e.go();
    const resultats = (await Promise.all(ecrivains.map((e) => e.fin))).map((f) => f.resultat);
    const domaine = lireJson(dossier, DOMAINE);
    const statuts = ids.map((id) => s.proposition(id).statut);
    assert.deepEqual(resultats.map((r) => r.ok).sort(), [false, true], JSON.stringify(resultats));
    const perdue = ids.filter((id, i) => statuts[i] === 'acceptée' && !domaine.entities.Salle.attributes[['noteA', 'noteB'][i]]);
    assert.deepEqual(perdue, [], 'aucune acceptation perdue');
    assert.equal(statuts.filter((x) => x === 'acceptée').length, 1);
    const refusee = resultats.find((r) => !r.ok);
    // Le second voit l'écriture du premier : sa proposition est rejouée sur l'état actuel, rien n'est écrit
    // (conception-edition-directe.md, section 12), et elle s'accepte au second appel sans rien perdre.
    assert.match(refusee.erreur, /rejouée sur l'état actuel/);
    const seconde = ids[statuts.indexOf('en attente')];
    assert.ok(seconde, 'la proposition refusée reste en attente');
    await s.accepter(seconde);
    const final = lireJson(dossier, DOMAINE).entities.Salle.attributes;
    assert.ok(final.noteA && final.noteB, 'les deux attributs sont écrits');
    assert.deepEqual(restes(dossier), []);
  });

  test('un fichier créé par l\'autre processus n\'est jamais supprimé', async () => {
    const dossier = copie();
    const ancien = lancer(['ancien', dossier, CATALOGUE]);
    await ancien.attendre((l) => l.pret);
    // L'autre écrivain crée une fonctionnalité (deux fichiers nouveaux) après que l'espace ancien a été lu.
    const s = await session(dossier);
    const p = await s.proposer({ demande: 'Nouvelle fonctionnalité', perimetre: [{ module: M }], operations: [{ op: 'ajouterFonctionnalite', module: M, fonctionnalite: 'suivre-salles', label: 'Suivre les salles', pourquoi: 'essai' }] });
    const r = await s.accepter(p.id);
    assert.ok(r.ecrits.some((f) => f.includes('suivre-salles')), JSON.stringify(r.ecrits));
    ancien.go();
    const { resultat } = await ancien.fin;
    assert.equal(resultat.ok, true, JSON.stringify(resultat));
    assert.deepEqual(resultat.supprimes, []);
    for (const f of r.ecrits.filter((x) => x.includes('suivre-salles'))) assert.ok(existsSync(join(dossier, f)), `${f} gardé`);
    assert.equal(lireJson(dossier, 'app.json').label, 'Libellé écrit par un espace ancien');
  });

  test('un refus du serveur MCP pendant une acceptation du studio : statut final cohérent avec ce qu\'a reçu chacun', async () => {
    for (let essai = 0; essai < 2; essai += 1) {
      const dossier = copie();
      const s = await session(dossier);
      const { id } = await s.proposer(ajouterAttribut('noteC'));
      const studio = lancer(['accepter', dossier, CATALOGUE, id]);
      const mcp = lancer(['refuser', dossier, CATALOGUE, id]);
      await Promise.all([studio.attendre((l) => l.pret), mcp.attendre((l) => l.pret)]);
      studio.go();
      mcp.go();
      const [a, r] = (await Promise.all([studio.fin, mcp.fin])).map((f) => f.resultat);
      const statut = s.proposition(id).statut;
      const ecrit = Boolean(lireJson(dossier, DOMAINE).entities.Salle.attributes.noteC);
      assert.notEqual(a.ok, r.ok, `un seul des deux réussit : ${JSON.stringify([a, r])}`);
      if (a.ok) {
        assert.equal(statut, 'acceptée');
        assert.equal(ecrit, true);
        assert.match(r.erreur, /déjà acceptée/);
      } else {
        assert.equal(statut, 'refusée');
        assert.equal(ecrit, false);
        assert.match(a.erreur, /déjà refusée/);
      }
    }
  });
});

describe('verrou', () => {
  test('verrou abandonné (processus tué) repris ; état laissé sur le disque vérifié', async () => {
    const dossier = copie();
    const tenant = lancer(['tenir', dossier, '0']);
    const { jeton } = await tenant.attendre((l) => l.tenu);
    assert.equal(JSON.parse(readFileSync(cheminsEcriture(dossier).verrou, 'utf8')).jeton, jeton);
    tenant.enfant.kill('SIGKILL');
    await tenant.fin;
    const t0 = Date.now();
    const vu = await sousVerrou(dossier, { ecrivain: 'essai' }, (d) => ({ jeton: d.jeton, lu: JSON.parse(readFileSync(cheminsEcriture(dossier).verrou, 'utf8')), reprise: d.reprise }));
    assert.ok(Date.now() - t0 < 2000, 'repris sans attendre le délai');
    assert.notEqual(vu.jeton, jeton);
    assert.equal(vu.lu.jeton, vu.jeton);
    assert.equal(vu.lu.pid, process.pid);
    assert.deepEqual(vu.reprise.verrous.map((v) => v.jeton), [jeton]);
    assert.deepEqual(restes(dossier), [], 'verrou rendu, rien ne reste');
  });

  test('un processus vivant garde son verrou : l\'attente renonce au bout de 5 s avec le message attendu', async () => {
    const dossier = copie();
    const tenant = lancer(['tenir', dossier, '0', 'assistant lancé à part']);
    await tenant.attendre((l) => l.tenu);
    const t0 = Date.now();
    await assert.rejects(sousVerrou(dossier, { ecrivain: 'studio' }, () => {}), (e) => {
      assert.ok(e instanceof ErreurEcriture);
      assert.equal(e.code, 'verrou-occupe');
      assert.equal(e.message, 'une autre écriture est en cours (assistant lancé à part) : réessayez');
      return true;
    });
    const duree = Date.now() - t0;
    assert.ok(duree >= 4900 && duree < 8000, `${duree} ms`);
    tenant.enfant.kill('SIGKILL');
    await tenant.fin;
  });

  test('deux repreneurs simultanés d\'un même verrou abandonné : un seul détient le verrou à la fois', async () => {
    const dossier = copie();
    poserVerrouAbandonne(dossier, await processusMort());
    const repreneurs = [lancer(['reprendre', dossier, '300']), lancer(['reprendre', dossier, '300'])];
    await Promise.all(repreneurs.map((r) => r.attendre((l) => l.pret)));
    for (const r of repreneurs) r.go();
    const [a, b] = (await Promise.all(repreneurs.map((r) => r.fin))).map((f) => f.resultat);
    assert.ok(a.ok && b.ok, JSON.stringify([a, b]));
    const [premier, second] = [a, b].sort((x, y) => x.pris - y.pris);
    assert.ok(second.pris >= premier.rendu, `intervalles disjoints : ${JSON.stringify([premier, second])}`);
    assert.equal([a, b].filter((r) => r.reprise?.verrous?.some((v) => v.jeton === 'abandonne')).length, 1, 'un seul a repris le verrou abandonné');
    assert.deepEqual(restes(dossier), []);
  });

  test('un verrou neuf pris entre-temps n\'est jamais retiré par un repreneur', () => {
    const dossier = copie();
    const { dossier: d, verrou } = cheminsEcriture(dossier);
    mkdirSync(d, { recursive: true });
    const juge = `${JSON.stringify({ jeton: 'ancien', pid: 999999, machine: hostname() })}\n`;
    const neuf = `${JSON.stringify({ jeton: 'neuf', pid: process.pid, machine: hostname() })}\n`;
    writeFileSync(verrou, neuf);
    assert.equal(reprendreVerrou(dossier, 'repreneur', { texte: juge }), false);
    assert.equal(readFileSync(verrou, 'utf8'), neuf, 'le verrou neuf est remis en place');
    assert.deepEqual(readdirSync(d), ['ecriture.verrou']);
    writeFileSync(verrou, juge);
    assert.equal(reprendreVerrou(dossier, 'repreneur', { texte: juge }), true);
    assert.deepEqual(readdirSync(d), []);
  });

  test('verrou lu pendant sa création : jamais vide', async () => {
    const dossier = copie();
    const { verrou } = cheminsEcriture(dossier);
    const boucle = lancer(['boucle', dossier, '400']);
    let lectures = 0;
    let vides = 0;
    let termine = false;
    boucle.fin.then(() => { termine = true; });
    while (!termine) {
      for (let i = 0; i < 200; i += 1) {
        let texte = null;
        try { texte = readFileSync(verrou, 'utf8'); } catch { continue; }
        lectures += 1;
        try { if (!JSON.parse(texte).jeton) vides += 1; } catch { vides += 1; }
      }
      await new Promise((ok) => setImmediate(ok));
    }
    assert.equal((await boucle.fin).resultat.ok, true);
    assert.ok(lectures > 0, 'le verrou a été lu pendant la boucle');
    assert.equal(vides, 0, `${vides} lectures vides ou incomplètes sur ${lectures}`);
  });

  test('écrivain qui a perdu son verrou : aucun renommage fait', async () => {
    const dossier = copie();
    const { verrou } = cheminsEcriture(dossier);
    const avant = readFileSync(join(dossier, DOMAINE), 'utf8');
    await assert.rejects(sousVerrou(dossier, { ecrivain: 'essai' }, () => transaction(dossier, (tx) => {
      tx.ecrire(join(dossier, DOMAINE), '{}\n');
      // Un repreneur a pris le verrou entre-temps.
      writeFileSync(verrou, `${JSON.stringify({ jeton: 'autre', pid: process.pid, machine: hostname() })}\n`);
    })), (e) => e instanceof ErreurEcriture && e.code === 'verrou-perdu' && /n'a pas été faite/.test(e.message));
    assert.equal(readFileSync(join(dossier, DOMAINE), 'utf8'), avant);
    assert.equal(JSON.parse(readFileSync(verrou, 'utf8')).jeton, 'autre', 'le verrou de l\'autre n\'est pas retiré');
    rmSync(verrou);
    assert.deepEqual(restes(dossier), [], 'temporaires retirés');
  });

  test('écriture par renommage : aucun lecteur ne lit de fichier tronqué', async () => {
    const dossier = copie();
    const ecrivain = lancer(['reecrire', dossier, DOMAINE, '60']);
    let lectures = 0;
    let termine = false;
    ecrivain.fin.then(() => { termine = true; });
    while (!termine) {
      for (let i = 0; i < 20; i += 1) {
        JSON.parse(readFileSync(join(dossier, DOMAINE), 'utf8'));
        lectures += 1;
      }
      await new Promise((ok) => setImmediate(ok));
    }
    assert.equal((await ecrivain.fin).resultat.ok, true);
    assert.ok(lectures > 20);
  });
});

describe('reprise à trois écrivains, restes et vie antérieure d\'un numéro de processus', () => {
  /** Remplace une fonction de node:fs le temps de f (le module d'écriture lit node:fs par son espace de noms). */
  async function enveloppant(nom, enveloppe, f) {
    const original = fs[nom];
    fs[nom] = function (...args) { return enveloppe(original.bind(this), ...args); };
    syncBuiltinESMExports();
    try { return await f(); } finally { fs[nom] = original; syncBuiltinESMExports(); }
  }
  /** Contenu d'un verrou (ou d'une attente) au nom d'un processus. */
  const contenuVerrou = (jeton, pid) => `${JSON.stringify({ jeton, pid, machine: hostname(), date: new Date().toISOString(), ecrivain: jeton })}\n`;
  /** Un processus vivant, le temps du test. */
  const vivant = () => {
    const e = spawn('sleep', ['60']);
    enfants.add(e);
    e.on('close', () => enfants.delete(e));
    return e;
  };

  test('un repreneur en retard ne retire jamais le verrou neuf d\'un autre, même si un troisième prend la place', async () => {
    const dossier = copie();
    const { dossier: d, verrou } = cheminsEcriture(dossier);
    mkdirSync(d, { recursive: true });
    const b = vivant();
    // A a jugé abandonné le verrou de X (mort) ; B l'a repris entre-temps et détient le sien.
    const juge = contenuVerrou('X', await processusMort());
    writeFileSync(verrou, contenuVerrou('B', b.pid));
    const c = vivant();
    // C prend la place dès qu'elle est libre (au premier link vers le verrou).
    let injecte = false;
    const r = await enveloppant('linkSync', (link, source, destination) => {
      if (!injecte && String(destination) === verrou) {
        injecte = true;
        const attente = join(d, 'c.attente');
        writeFileSync(attente, contenuVerrou('C', c.pid));
        try { link(attente, verrou); } catch { /* place prise */ }
        rmSync(attente);
      }
      return link(source, destination);
    }, () => reprendreVerrou(dossier, 'A', { texte: juge }));
    assert.equal(r, false, 'le verrou jugé n\'est plus là : rien n\'est retiré');
    assert.equal(JSON.parse(readFileSync(verrou, 'utf8')).jeton, 'B', 'le verrou neuf de B reste en place');
    assert.deepEqual(readdirSync(d), ['ecriture.verrou']);
    b.kill(); c.kill();
  });

  test('pendant la remise en place d\'un verrou renommé par erreur, un troisième prend la place : le verrou renommé n\'est jamais supprimé', async () => {
    const dossier = copie();
    const { dossier: d, verrou } = cheminsEcriture(dossier);
    mkdirSync(d, { recursive: true });
    const a = vivant();
    const c = vivant();
    const juge = contenuVerrou('X', await processusMort());
    writeFileSync(verrou, juge);
    // Juste avant le renommage, le verrou jugé est remplacé par celui de A (processus figé puis repris, section 20) ;
    // C prend la place pendant la remise en place.
    const neuf = contenuVerrou('A', a.pid);
    let r;
    await enveloppant('renameSync', (rename, source, destination) => {
      if (String(source) === verrou) writeFileSync(verrou, neuf);
      return rename(source, destination);
    }, () => enveloppant('linkSync', (link, source, destination) => {
      if (String(source).includes('.repris.') && String(destination) === verrou) {
        const attente = join(d, 'c.attente');
        writeFileSync(attente, contenuVerrou('C', c.pid));
        link(attente, verrou);
        rmSync(attente);
      }
      return link(source, destination);
    }, () => { r = reprendreVerrou(dossier, 'B', { texte: juge }); }));
    assert.equal(r, false);
    assert.equal(JSON.parse(readFileSync(verrou, 'utf8')).jeton, 'C');
    const gardes = readdirSync(d).filter((f) => readFileSync(join(d, f), 'utf8') === neuf);
    assert.equal(gardes.length, 1, `le verrou de A est gardé sous un autre nom, jamais supprimé : ${readdirSync(d).join(', ')}`);
    a.kill(); c.kill();
  });

  test('un verrou laissé par une vie antérieure de ce numéro de processus est repris aussitôt', async () => {
    const dossier = copie();
    const { dossier: d, verrou } = cheminsEcriture(dossier);
    mkdirSync(d, { recursive: true });
    writeFileSync(verrou, contenuVerrou('vie-anterieure', process.pid));
    const t0 = Date.now();
    const vu = await sousVerrou(dossier, { ecrivain: 'essai' }, (det) => det.reprise);
    assert.ok(Date.now() - t0 < 1000, `${Date.now() - t0} ms`);
    assert.deepEqual(vu.verrous.map((v) => v.jeton), ['vie-anterieure']);
    writeFileSync(verrou, contenuVerrou('vie-anterieure-2', process.pid));
    const t1 = Date.now();
    transaction(dossier, (tx) => tx.ecrire(join(dossier, 'essai.txt'), 'x'));
    assert.ok(Date.now() - t1 < 1000, 'la prise synchrone ne refuse pas');
    assert.deepEqual(restes(dossier), []);
  });

  test('les attentes et verrous renommés laissés par un processus tué sont retirés ; ceux d\'un vivant restent', async () => {
    const dossier = copie();
    const { dossier: d } = cheminsEcriture(dossier);
    mkdirSync(d, { recursive: true });
    const mort = await processusMort();
    const v = vivant();
    writeFileSync(join(d, 'ecriture.verrou.mort1.attente'), contenuVerrou('mort1', mort));
    writeFileSync(join(d, 'ecriture.reprise.mort2.attente'), contenuVerrou('mort2', mort));
    writeFileSync(join(d, 'ecriture.verrou.repris.mort3'), contenuVerrou('mort3', mort));
    writeFileSync(join(d, 'ecriture.verrou.vivant.attente'), contenuVerrou('vivant', v.pid));
    await sousVerrou(dossier, { ecrivain: 'essai' }, () => {});
    assert.deepEqual(restes(dossier), ['.defar/ecriture.verrou.vivant.attente']);
    v.kill();
  });

  test('une reprise laissée en plan (processus tué) n\'empêche pas de reprendre un verrou abandonné', async () => {
    const dossier = copie();
    const { dossier: d } = cheminsEcriture(dossier);
    const mort = await processusMort();
    poserVerrouAbandonne(dossier, mort);
    writeFileSync(join(d, 'ecriture.reprise'), contenuVerrou('repreneur-mort', mort));
    const t0 = Date.now();
    const vu = await sousVerrou(dossier, { ecrivain: 'essai' }, (det) => det.reprise);
    assert.ok(Date.now() - t0 < 1000);
    assert.deepEqual(vu.verrous.map((x) => x.jeton), ['abandonne']);
    assert.deepEqual(restes(dossier), []);
  });
});

describe('écrivain tué en cours d\'écriture : l\'écrivain suivant termine l\'intention', () => {
  const RENOMMAGE = { demande: 'Renommer Salle en Local', perimetre: [{ module: M, entite: 'Salle' }, { module: M, entite: 'Local' }], operations: [{ op: 'renommer', genre: 'entite', module: M, ancien: 'Salle', nouveau: 'Local', pourquoi: 'essai' }] };

  test('acceptation tuée entre deux renommages : état final complet, registre cohérent', async () => {
    const dossier = copie();
    const s = await session(dossier);
    const { id } = await s.proposer(RENOMMAGE);
    const avant = contenus(dossier);
    const attendu = Object.fromEntries([...appliquerOperations(clonerEspace(ouvrirEspace(dossier, { catalogue: CATALOGUE })), [RENOMMAGE.operations[0]]).espace.fichiers].map(([f, d]) => [f, JSON.stringify(d)]));
    assert.ok(Object.keys(attendu).filter((f) => attendu[f] !== avant[f]).length >= 2, 'l\'acceptation écrit plusieurs fichiers');
    const { signal } = await lancer(['tuer', dossier, CATALOGUE, 'projet', '1', 'accepter', id]).fin;
    assert.equal(signal, 'SIGKILL');
    const milieu = contenus(dossier);
    assert.ok(Object.keys(attendu).some((f) => milieu[f] === attendu[f] && avant[f] !== attendu[f]) && Object.keys(attendu).some((f) => milieu[f] !== attendu[f]), 'tué entre deux renommages');
    assert.ok(existsSync(cheminsEcriture(dossier).intention), 'intention laissée');
    // L'écrivain suivant (ici, un refus d'une autre proposition) termine l'intention avant d'écrire.
    const autre = await s.proposer(ajouterAttribut('noteD'));
    await s.refuser(autre.id);
    assert.deepEqual(contenus(dossier), attendu, 'état final complet');
    assert.equal(s.proposition(id).statut, 'acceptée');
    assert.deepEqual(restes(dossier), []);
  });

  test('acceptation tuée avant l\'intention : état inchangé, proposition en attente, acceptation reprise', async () => {
    const dossier = copie();
    const s = await session(dossier);
    const { id } = await s.proposer(RENOMMAGE);
    const avant = contenus(dossier);
    const { signal } = await lancer(['tuer', dossier, CATALOGUE, 'intention', '1', 'accepter', id]).fin;
    assert.equal(signal, 'SIGKILL');
    assert.ok(restes(dossier).some((f) => f.includes('.defar-tmp-')), 'des temporaires restent');
    assert.equal(s.proposition(id).statut, 'en attente');
    const r = await s.accepter(id);
    assert.ok(r.ecrits.length >= 2);
    assert.notDeepEqual(contenus(dossier), avant);
    assert.equal(s.proposition(id).statut, 'acceptée');
    assert.deepEqual(restes(dossier), [], 'temporaires orphelins retirés');
  });

  test('publication tuée entre deux renommages : publiée par l\'écrivain suivant, brouillon archivé, décisions complétées', async () => {
    const dossier = copie();
    const s = await session(dossier);
    const { id } = await s.proposer(RENOMMAGE);
    await s.accepter(id, null, { brouillon: true });
    const attendu = contenus(dossierBrouillon(dossier));
    const fiche = brouillonOuvert(dossier);
    const { signal } = await lancer(['tuer', dossier, CATALOGUE, 'projet', '1', 'publier']).fin;
    assert.equal(signal, 'SIGKILL');
    assert.ok(existsSync(cheminsEcriture(dossier).intention));
    const suivante = await session(dossier);
    await assert.rejects(suivante.publierBrouillon(), /aucun brouillon ouvert/);
    assert.deepEqual(contenus(dossier), attendu, 'projet égal au brouillon');
    assert.equal(brouillonOuvert(dossier), null);
    const archive = JSON.parse(readFileSync(join(dossier, '.defar', 'brouillons', `${fiche.id}.json`), 'utf8'));
    assert.equal(archive.statut, 'publié');
    assert.equal(suivante.proposition(id).decision.publication.statut, 'publié');
    assert.deepEqual(restes(dossier), []);
  });

  test('publication tuée avant l\'intention : projet inchangé, brouillon ouvert, publication reprise', async () => {
    const dossier = copie();
    const s = await session(dossier);
    const { id } = await s.proposer(RENOMMAGE);
    await s.accepter(id, null, { brouillon: true });
    const avant = contenus(dossier);
    const attendu = contenus(dossierBrouillon(dossier));
    const { signal } = await lancer(['tuer', dossier, CATALOGUE, 'intention', '1', 'publier']).fin;
    assert.equal(signal, 'SIGKILL');
    assert.deepEqual(contenus(dossier), avant);
    assert.ok(brouillonOuvert(dossier));
    const r = await (await session(dossier)).publierBrouillon();
    assert.equal(r.fiche.statut, 'publié');
    assert.deepEqual(contenus(dossier), attendu);
    assert.deepEqual(restes(dossier), []);
  });
});

describe('détenteur figé après sa vérification de détention', () => {
  test('publication figée au premier pas, verrou repris : le repreneur termine la publication, la saisie suivante n\'est jamais défaite par le réveillé', async () => {
    const dossier = copie();
    const s = await session(dossier);
    const SALLE = { sorte: 'entite', module: M, nom: 'Salle' };
    const libelle = (attribut, label) => ({ op: 'modifierAttribut', module: M, entite: 'Salle', attribut, changements: { label } });
    const { empreinteElement } = await import('../src/empreintes.js');
    await s.saisir({ element: SALLE, empreinteElement: empreinteElement(s.actualiser(), SALLE), operation: libelle('localisation', 'Saisie du brouillon b1') });
    assert.equal(brouillonOuvert(dossier).id, 'b1');
    // A publie b1 et se fige au premier pas ; son verrou passe pour abandonné au bout de 400 ms de silence.
    const a = lancer(['figer', dossier, CATALOGUE, '5000']);
    await a.attendre((l) => l.fige);
    const { REGLAGES_VERROU, reglerVerrou } = await import('../src/ecriture.js');
    const silence = REGLAGES_VERROU.silence;
    reglerVerrou({ silence: 400 });
    let r;
    try {
      await new Promise((ok) => { setTimeout(ok, 700); });
      const b = await session(dossier);
      r = await b.saisir({ element: SALLE, empreinteElement: empreinteElement(b.actualiser(), SALLE), operation: libelle('capacite', 'Saisie de B') });
    } finally { reglerVerrou({ silence }); }
    assert.equal(r.ecrit, true);
    assert.equal(r.brouillon.id, 'b2', 'la publication de b1 a été terminée par le repreneur, la saisie de B ouvre b2');
    assert.ok(!a.lignes.some((l) => l.reveil), 'A est encore figé quand B a écrit');
    const fin = await a.fin;
    assert.ok(a.lignes.some((l) => l.reveil));
    assert.equal(fin.resultat.ok, false, JSON.stringify(fin.resultat));
    assert.equal(fin.resultat.code, 'verrou-perdu');
    // Rien de B n'est perdu : brouillon b2 ouvert, sa saisie dans la copie ; b1 publié et archivé une fois.
    assert.equal(brouillonOuvert(dossier)?.id, 'b2');
    assert.equal(lireJson(dossierBrouillon(dossier), DOMAINE).entities.Salle.attributes.capacite.label, 'Saisie de B');
    assert.equal(lireJson(dossier, DOMAINE).entities.Salle.attributes.localisation.label, 'Saisie du brouillon b1');
    assert.equal(JSON.parse(readFileSync(join(dossier, '.defar', 'brouillons', 'b1.json'), 'utf8')).statut, 'publié');
    assert.deepEqual(restes(dossier), []);
  });
  test('rejeu d\'une intention : une suppression dont la cible a été recréée depuis est sautée, l\'intention renommée avant ses pas', async () => {
    const dossier = copie();
    const { terminerIntention, FORMAT_INTENTION } = await import('../src/ecriture.js');
    const { dossier: d, intention } = cheminsEcriture(dossier);
    mkdirSync(join(d, 'brouillon'), { recursive: true });
    writeFileSync(join(d, 'brouillon', 'brouillon.json'), '{"id":"b2"}\n');
    writeFileSync(join(dossier, 'a-retirer.txt'), 'ancien\n');
    writeFileSync(join(dossier, 'recree.txt'), 'nouveau\n');
    const { createHash } = await import('node:crypto');
    const empreinte = (t) => createHash('sha256').update(t).digest('hex');
    writeFileSync(intention, JSON.stringify({ format: FORMAT_INTENTION, jeton: 'ancien', ecrivain: 'studio', pas: [
      { supprimer: '.defar/brouillon', cible: { inoeud: '1', naissance: 0 } },
      { supprimer: 'a-retirer.txt', cible: { empreinte: empreinte('ancien\n') } },
      { supprimer: 'recree.txt', cible: { empreinte: empreinte('ancien\n') } },
      { supprimer: 'absent-a-l-intention.txt', cible: { absent: true } },
    ] }));
    writeFileSync(join(dossier, 'absent-a-l-intention.txt'), 'créé depuis\n');
    const bilan = terminerIntention(dossier);
    assert.deepEqual(bilan.ecarts, ['.defar/brouillon', 'recree.txt', 'absent-a-l-intention.txt']);
    assert.ok(existsSync(join(d, 'brouillon', 'brouillon.json')), 'le dossier recréé est gardé');
    assert.ok(!existsSync(join(dossier, 'a-retirer.txt')), 'la cible repérée est supprimée');
    assert.ok(existsSync(join(dossier, 'recree.txt')) && existsSync(join(dossier, 'absent-a-l-intention.txt')));
    assert.deepEqual(restes(dossier), [], 'intention retirée, aucune copie de reprise laissée');
  });
});

describe('publication et suppressions par chemin', () => {
  const SUPPRIMER_ECRAN = {
    demande: 'Retirer la liste des types de salle',
    perimetre: [{ module: M }, { application: true }],
    operations: [
      { op: 'supprimer', fichier: 'app.json', chemin: '/menu/1/items/1', pourquoi: 'essai' },
      { op: 'supprimer', fichier: FEATURE, chemin: '/menu/1', pourquoi: 'essai' },
      { op: 'supprimer', fichier: ECRAN, chemin: '', pourquoi: 'essai' },
    ],
  };

  test('brouillon qui supprime un écran : publication sans le fichier', async () => {
    const dossier = copie();
    const s = await session(dossier);
    const p = await s.proposer(SUPPRIMER_ECRAN);
    assert.equal(p.valide, true, JSON.stringify(p.introduites));
    await s.accepter(p.id, null, { brouillon: true });
    assert.ok(existsSync(join(dossier, ECRAN)), 'le projet n\'est pas touché avant la publication');
    const r = await s.publierBrouillon();
    assert.deepEqual(r.supprimes, [ECRAN]);
    assert.ok(!existsSync(join(dossier, ECRAN)));
  });

  test('un fichier créé entre-temps hors brouillon fait refuser la publication et n\'est jamais supprimé', async () => {
    const dossier = copie();
    const s = await session(dossier);
    const p = await s.proposer(SUPPRIMER_ECRAN);
    await s.accepter(p.id, null, { brouillon: true });
    const nouveau = `modules/${M}/features/gerer-salles/screens/salle-plan.json`;
    writeFileSync(join(dossier, nouveau), readFileSync(join(dossier, ECRAN), 'utf8').replace('"type-salle-list"', '"salle-plan"'));
    await assert.rejects(s.publierBrouillon(), /le projet a changé depuis l'ouverture du brouillon/);
    assert.ok(existsSync(join(dossier, nouveau)), 'jamais supprimé');
    assert.ok(existsSync(join(dossier, ECRAN)), 'rien n\'est publié');
    assert.ok(brouillonOuvert(dossier));
  });

  test('passage de l\'atelier pendant un brouillon ouvert : provenance.json gardé, publication possible', async () => {
    const dossier = copie();
    const ILOT = `modules/${M}/implementations/reference/rules.pasDeChevauchement.js`;
    const PROVENANCE = `modules/${M}/implementations/reference/provenance.json`;
    rmSync(join(dossier, ILOT));
    const s = await session(dossier);
    const p = await s.proposer(ajouterAttribut('noteE'));
    await s.accepter(p.id, null, { brouillon: true });
    const { implementer } = await import('../src/fabrication/implementer.js');
    const bilan = await implementer({ dossierProjet: dossier, catalogue: CATALOGUE, agent: `node ${join(racine, 'tests/fabrication/agents/bon.mjs')}`, elements: ['reservations:rules.pasDeChevauchement'] });
    assert.equal(bilan.ok, true, JSON.stringify(bilan.resultats));
    const provenance = readFileSync(join(dossier, PROVENANCE), 'utf8');
    assert.ok(existsSync(join(dossier, ILOT)));
    assert.ok(!existsSync(join(dossierBrouillon(dossier), PROVENANCE)), 'l\'atelier écrit dans le projet, pas dans le brouillon');
    const r = await s.publierBrouillon();
    assert.equal(r.fiche.statut, 'publié');
    assert.equal(readFileSync(join(dossier, PROVENANCE), 'utf8'), provenance, 'provenance gardée');
    assert.ok(existsSync(join(dossier, ILOT)), 'l\'implémentation écrite par l\'atelier est gardée');
    assert.ok(!r.ecrits.some((f) => f.includes('implementations/')) && !r.supprimes.some((f) => f.includes('implementations/')));
    assert.ok(lireJson(dossier, DOMAINE).entities.Salle.attributes.noteE);
    assert.deepEqual(restes(dossier), []);
  });
});
