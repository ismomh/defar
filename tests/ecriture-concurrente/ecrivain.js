#!/usr/bin/env node
// Écrivain d'un second processus pour tests/ecriture-concurrente.test.js (docs/conception-edition-directe.md,
// section 19). Il écrit sur sa sortie des lignes JSON ; la dernière est son résultat. Modes :
//   accepter <projet> <catalogue> <id> [brouillon]   session neuve, « pret », attend « go », accepte la proposition ;
//   refuser <projet> <catalogue> <id>                 de même, refuse la proposition (serveur MCP lancé à part) ;
//   tenir <projet> <ms> [ecrivain]                   prend le verrou, écrit { tenu, jeton }, le garde <ms> (0 : jusqu'à
//                                                    ce qu'on le tue), puis le rend ;
//   reprendre <projet> <ms>                          « pret », attend « go », prend le verrou (en reprenant un verrou
//                                                    abandonné au besoin), le garde <ms> : { pris, rendu } (horloge) ;
//   boucle <projet> <n>                              prend et rend le verrou <n> fois ;
//   reecrire <projet> <fichier> <n>                  réécrit <n> fois un fichier par l'écriture commune, deux contenus
//                                                    de tailles différentes en alternance ;
//   ancien <projet> <catalogue>                      ouvre l'espace, « pret », attend « go », puis écrit cet espace
//                                                    (relu avant l'écriture de l'autre processus), un libellé changé ;
//   tuer <projet> <catalogue> <quand> <n> accepter <id> | publier
//                                                    se tue (SIGKILL) pendant l'écriture : quand = « projet », juste
//                                                    après le n-ième renommage qui atterrit dans le projet (hors
//                                                    .defar) ; « intention », juste avant de poser l'intention ;
//   figer <projet> <catalogue> <ms>                  publie le brouillon et se fige <ms> (Atomics.wait : ni battement
//                                                    ni boucle d'événements, comme un processus suspendu) au premier
//                                                    pas de l'intention, après la vérification de détention ; écrit
//                                                    { fige } au début du figement, { reveil } à la fin.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';

const [mode, projet, ...reste] = process.argv.slice(2);
const sortir = (r) => process.stdout.write(`${JSON.stringify(r)}\n`);
const attendreGo = () => new Promise((ok) => {
  const l = createInterface({ input: process.stdin });
  l.on('line', (x) => { if (x.trim() === 'go') { l.close(); ok(); } });
});
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/** Enveloppe renameSync avant le chargement du code de l'outillage (syncBuiltinESMExports). */
function tuerPendant(quand, n, racine) {
  const base = resolve(racine);
  const rename = fs.renameSync;
  let compte = 0;
  fs.renameSync = function enveloppe(source, destination) {
    const r = relative(base, resolve(String(destination)));
    if (quand === 'intention' && r === join('.defar', 'ecriture.intention')) process.kill(process.pid, 'SIGKILL');
    const resultat = rename.call(this, source, destination);
    if (quand === 'projet' && r && !r.startsWith('..') && !isAbsolute(r) && !r.split(sep).some((s) => s.startsWith('.'))) {
      compte += 1;
      if (compte >= n) process.kill(process.pid, 'SIGKILL');
    }
    return resultat;
  };
  syncBuiltinESMExports();
}

/** Fige le processus au premier pas de l'intention (premier temporaire regardé après la pose de l'intention). */
function figerAuPremierPas(ms, racine) {
  const base = resolve(racine);
  const rename = fs.renameSync;
  const exists = fs.existsSync;
  let posee = false;
  let fige = false;
  fs.renameSync = function enveloppe(source, destination) {
    const r = rename.call(this, source, destination);
    if (relative(base, resolve(String(destination))) === join('.defar', 'ecriture.intention')) posee = true;
    return r;
  };
  fs.existsSync = function enveloppe(chemin) {
    if (posee && !fige && String(chemin).includes('.defar-tmp-')) {
      fige = true;
      fs.writeSync(1, `${JSON.stringify({ fige: true })}\n`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
      fs.writeSync(1, `${JSON.stringify({ reveil: true })}\n`);
    }
    return exists.call(this, chemin);
  };
  syncBuiltinESMExports();
}

try {
  if (mode === 'accepter' || mode === 'refuser') {
    const [catalogue, id, brouillon] = reste;
    const { ouvrirSession } = await import('../../src/assistant/outils.js');
    const session = ouvrirSession(projet, { catalogue, enregistrer: true, source: mode === 'refuser' ? 'assistant' : 'studio' });
    await session.types();
    await session.valider();
    sortir({ pret: true });
    await attendreGo();
    try {
      const r = mode === 'accepter' ? await session.accepter(id, null, { brouillon: brouillon === 'brouillon' }) : await session.refuser(id);
      sortir({ ok: true, ...(r.ecrits ? { ecrits: r.ecrits } : {}) });
    } catch (e) { sortir({ ok: false, erreur: e.message }); }
  } else if (mode === 'tenir') {
    const [ms, ecrivain] = reste;
    const { sousVerrou } = await import('../../src/ecriture.js');
    await sousVerrou(projet, { ecrivain: ecrivain ?? 'assistant lancé à part' }, async (d) => {
      sortir({ tenu: true, jeton: d.jeton, pid: process.pid });
      if (Number(ms) > 0) await pause(Number(ms)); else await new Promise(() => { setInterval(() => {}, 1000); });
    });
    sortir({ rendu: true });
  } else if (mode === 'reprendre') {
    const [ms] = reste;
    const { sousVerrou } = await import('../../src/ecriture.js');
    sortir({ pret: true });
    await attendreGo();
    const r = await sousVerrou(projet, { ecrivain: 'repreneur' }, async (d) => {
      const pris = Date.now();
      await pause(Number(ms));
      return { pris, rendu: Date.now(), reprise: d.reprise };
    });
    sortir({ ok: true, ...r });
  } else if (mode === 'boucle') {
    const [n] = reste;
    const { sousVerrouSync } = await import('../../src/ecriture.js');
    for (let i = 0; i < Number(n); i += 1) sousVerrouSync(projet, { ecrivain: 'boucle' }, () => {});
    sortir({ ok: true });
  } else if (mode === 'reecrire') {
    const [fichier, n] = reste;
    const { transaction } = await import('../../src/ecriture.js');
    const chemin = join(projet, fichier);
    const document = JSON.parse(fs.readFileSync(chemin, 'utf8'));
    const long = { ...document, description: 'x'.repeat(200_000) };
    for (let i = 0; i < Number(n); i += 1) transaction(projet, (tx) => tx.ecrireJson(chemin, i % 2 ? document : long), { ecrivain: 'reecriture' });
    sortir({ ok: true });
  } else if (mode === 'ancien') {
    const [catalogue] = reste;
    const { ouvrirEspace, clonerEspace, ecrireEspace, fichiersRetires } = await import('../../src/espace.js');
    const avant = ouvrirEspace(projet, { catalogue });
    sortir({ pret: true });
    await attendreGo();
    const espace = clonerEspace(avant);
    espace.fichiers.get('app.json').label = 'Libellé écrit par un espace ancien';
    const r = ecrireEspace(espace, { supprimer: fichiersRetires(avant, espace), ecrivain: 'ancien' });
    sortir({ ok: true, ...r });
  } else if (mode === 'tuer') {
    const [catalogue, quand, n, action, id] = reste;
    tuerPendant(quand, Number(n), projet);
    const { ouvrirSession } = await import('../../src/assistant/outils.js');
    const session = ouvrirSession(projet, { catalogue, enregistrer: true, source: 'studio' });
    await session.types();
    const r = action === 'publier' ? await session.publierBrouillon() : await session.accepter(id, null);
    sortir({ ok: true, nonTue: true, ecrits: r.ecrits });
  } else if (mode === 'figer') {
    const [catalogue, ms] = reste;
    figerAuPremierPas(Number(ms), projet);
    const { ouvrirSession } = await import('../../src/assistant/outils.js');
    const session = ouvrirSession(projet, { catalogue, enregistrer: true, source: 'studio' });
    await session.types();
    const r = await session.publierBrouillon();
    sortir({ ok: true, ecrits: r.ecrits });
  } else {
    sortir({ ok: false, erreur: `mode inconnu : ${mode}` });
    process.exitCode = 2;
  }
} catch (e) {
  sortir({ ok: false, erreur: e.message, code: e.code ?? null });
}
process.exit(process.exitCode ?? 0);
