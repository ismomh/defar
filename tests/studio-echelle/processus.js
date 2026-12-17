#!/usr/bin/env node
// Processus auxiliaires du banc de l'édition directe (chantier 13, docs/conception-edition-directe.md, section 4),
// lancés par tests/studio-echelle/edition.js sur une copie temporaire d'un projet :
//   accepter <projet> <catalogue> <id>         écrivain d'un second processus : ouvre une session avec registre,
//                                              valide une fois (échauffement), écrit « pret », attend « go » sur
//                                              son entrée, accepte la proposition <id> et écrit le résultat (JSON) ;
//   publier <projet> <catalogue> <n>           publie le brouillon ouvert et se tue (SIGKILL) juste après la n-ième
//                                              écriture qui atterrit dans le projet (fichier visible, hors .defar) ;
//   froid <projet> <catalogue> <variante> <saisie>
//                                              première saisie directe d'un studio neuf (POST /api/saisies, qui
//                                              ouvre un brouillon) : « page » après les lectures d'ouverture de la
//                                              page (résumé, index, fiche), « demarrage » sans rien avant (l'empreinte
//                                              de l'élément calculée à part) ; écrit les durées (JSON).
// Le dernier JSON écrit sur la sortie est le résultat ; rien d'autre n'y est écrit.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';

const [mode, projet, catalogue, argument, supplement] = process.argv.slice(2);
const sortir = (r) => process.stdout.write(`${JSON.stringify(r)}\n`);

/**
 * Tue le processus juste après la `n`-ième écriture qui atterrit dans `racine` : un fichier écrit, renommé vers sa
 * destination, copié ou supprimé, dont aucun segment du chemin n'est caché (ni .defar, ni temporaire caché). Les
 * fonctions de node:fs sont enveloppées avant le chargement du code du studio (syncBuiltinESMExports : les imports
 * nommés et les espaces de noms de node:fs voient l'enveloppe).
 */
function tuerApres(n, racine) {
  const base = resolve(racine);
  let compte = 0;
  const atterrit = (chemin) => {
    if (typeof chemin !== 'string' && !(chemin instanceof URL)) return false;
    const r = relative(base, resolve(String(chemin)));
    return Boolean(r) && !r.startsWith('..') && !isAbsolute(r) && !r.split(sep).some((s) => s.startsWith('.'));
  };
  const envelopper = (nom, position) => {
    const f = fs[nom];
    fs[nom] = function enveloppe(...a) {
      const r = f.apply(this, a);
      if (atterrit(a[position])) {
        compte += 1;
        if (compte >= n) process.kill(process.pid, 'SIGKILL');
      }
      return r;
    };
  };
  envelopper('writeFileSync', 0);
  envelopper('renameSync', 1);
  envelopper('copyFileSync', 1);
  envelopper('rmSync', 0);
  envelopper('unlinkSync', 0);
  syncBuiltinESMExports();
}

const attendreLigne = (attendue) => new Promise((ok) => {
  const l = createInterface({ input: process.stdin });
  l.on('line', (x) => { if (x.trim() === attendue) { l.close(); ok(); } });
});

if (mode === 'accepter') {
  const { ouvrirSession } = await import('../../src/assistant/outils.js');
  const session = ouvrirSession(projet, { catalogue, enregistrer: true, source: 'studio' });
  await session.types();
  await session.valider();
  process.stdout.write('pret\n');
  await attendreLigne('go');
  try {
    const r = await session.accepter(argument, null);
    sortir({ ok: true, cible: r.cible, ecrits: r.ecrits });
  } catch (e) {
    sortir({ ok: false, erreur: e.message });
  }
  process.exit(0);
} else if (mode === 'publier') {
  tuerApres(Number(argument), projet);
  const { ouvrirSession } = await import('../../src/assistant/outils.js');
  const session = ouvrirSession(projet, { catalogue, enregistrer: true, source: 'studio' });
  await session.types();
  try {
    const r = await session.publierBrouillon();
    sortir({ ok: true, ecrits: r.ecrits });
  } catch (e) {
    sortir({ ok: false, erreur: e.message });
  }
  process.exit(0);
} else if (mode === 'froid') {
  const t0 = performance.now();
  const { demarrerStudio } = await import('../../src/studio/serveur.js');
  const { appeler } = await import('./banc.js');
  const { corpsDeSaisie } = await import('./edition.js');
  const saisie = JSON.parse(supplement);
  const studio = await demarrerStudio(projet, { catalogue, moteur: 'simule' });
  const r = { chargement: Math.round(performance.now() - t0) };
  let empreinte = null;
  try {
    if (argument !== 'page') {
      // Sans rien lire par le studio : l'empreinte que porterait la fiche, calculée sur le projet lu à part.
      const [{ ouvrirEspace }, { empreinteElement }] = await Promise.all([import('../../src/espace.js'), import('../../src/empreintes.js')]);
      empreinte = empreinteElement(ouvrirEspace(projet, { catalogue }), { sorte: 'entite', module: saisie.module, nom: saisie.entite });
    }
    if (argument === 'page') {
      // Ce que lit la page à son ouverture (dessin.js, charger) puis la fiche de l'élément où l'analyste saisit.
      const ouverture = [await appeler(studio, 'GET', '/api/projet'), await appeler(studio, 'GET', '/api/propositions'), await appeler(studio, 'GET', '/api/modele/index'),
        await appeler(studio, 'GET', `/api/modele/element?sorte=entite&module=${encodeURIComponent(saisie.module)}&nom=${encodeURIComponent(saisie.entite)}`)];
      if (ouverture.some((x) => x.status !== 200)) throw new Error(`ouverture de la page : ${ouverture.map((x) => x.status).join(', ')}`);
      r.ouverture = ouverture.reduce((n, x) => n + x.ms, 0);
      r.ouvertureProjet = ouverture[0].ms;
      empreinte = ouverture[3].corps.empreinteElement;
    }
    const s = await appeler(studio, 'POST', '/api/saisies', corpsDeSaisie(saisie, 'à froid', empreinte));
    if (s.status !== 200 || !s.corps?.brouillon?.nouveau) throw new Error(`saisie refusée (${s.status}) : ${s.corps?.erreur ?? ''}`);
    Object.assign(r, { total: s.ms });
    sortir({ ok: true, ...r });
  } catch (e) {
    sortir({ ok: false, erreur: e.message });
  } finally { await studio.fermer(); }
  process.exit(0);
} else {
  sortir({ ok: false, erreur: `mode inconnu : ${mode}` });
  process.exit(2);
}
