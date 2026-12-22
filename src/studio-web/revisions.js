// Versions d'un projet (W6) : chaque publication devient une révision Git, faite par le serveur au nom de la personne.
// L'analyste ne voit que des versions ; un développeur y trouve un dépôt ordinaire.
//
// Git est appelé sans interpréteur de commandes, sans crochets, et sans les réglages de la machine. Une publication
// laisse d'abord son intention (<donnees>/studio/publications/<projet>.json) : si le serveur s'arrête entre l'écriture
// du projet et la révision, `terminer` fait la révision, avec son auteur et sa phrase, avant toute autre écriture.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { sousVerrou, transaction } from '../ecriture.js';
import { Refus } from './registre.js';

const executer = promisify(execFile);
const STUDIO = { id: 'studio', nom: 'Studio defar' };
const DOMAINE = 'studio.invalid';
const REGLAGES = ['core.hooksPath=/dev/null', 'core.fsmonitor=false', 'core.autocrlf=false', 'core.symlinks=false', 'commit.gpgsign=false', 'core.quotePath=false'].flatMap((r) => ['-c', r]);
const SHA = /^[0-9a-f]{40}$/;
/** Ligne de fin du message d'une version : ce que la publication n'a pas pu vérifier, sans l'empêcher. */
const MENTION = 'Scenarios-en-echec';
const signature = (nom) => nom.replace(/[<>\u0000-\u001f\u007f]/g, ' ').trim() || 'Inconnu';

export function creerRevisions({ donnees, dossierDuProjet }) {
  const publications = join(donnees, 'studio', 'publications');
  mkdirSync(publications, { recursive: true, mode: 0o700 });
  const intentionDe = (projet) => join(publications, `${projet}.json`);

  async function git(projet, args, { par = STUDIO, date = null, env = {} } = {}) {
    const dossier = dossierDuProjet(projet);
    const qui = { GIT_AUTHOR_NAME: signature(par.nom), GIT_AUTHOR_EMAIL: `${par.id}@${DOMAINE}`, GIT_COMMITTER_NAME: STUDIO.nom, GIT_COMMITTER_EMAIL: `${STUDIO.id}@${DOMAINE}`, ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) };
    const { stdout } = await executer('git', [...REGLAGES, `--git-dir=${join(dossier, '.git')}`, `--work-tree=${dossier}`, ...args], {
      cwd: dossier, maxBuffer: 64 * 1024 * 1024, timeout: 60 * 1000,
      env: { PATH: process.env.PATH, LC_ALL: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', ...qui, ...env },
    });
    return stdout;
  }

  const existeDepot = (projet) => existsSync(join(dossierDuProjet(projet), '.git', 'HEAD'));
  /** Révision de l'état du projet, s'il a changé ; rend vrai si elle est faite. */
  async function reviser(projet, { par, phrase, echecs = 0, date }) {
    await git(projet, ['add', '--all', '--', '.']);
    if (!(await git(projet, ['status', '--porcelain', '--untracked-files=no'])).trim()) return false;
    await git(projet, ['commit', '--quiet', '--no-verify', '--cleanup=verbatim', '-m', phrase, ...(echecs ? ['-m', `${MENTION}: ${echecs}`] : [])], { par, date });
    return true;
  }

  const publie = async (projet) => { try { await git(projet, ['rev-parse', '--verify', '--quiet', 'HEAD']); return true; } catch { return false; } };

  /** Dépôt du projet, créé au besoin avec une première version de l'état présent ; `neuf` : sans version, rien n'est encore publié. */
  async function preparer(projet, par = STUDIO, { neuf = false } = {}) {
    if (existeDepot(projet)) return;
    await git(projet, ['init', '--quiet', '--initial-branch=main', '--template=']);
    mkdirSync(join(dossierDuProjet(projet), '.git', 'info'), { recursive: true });
    // Brouillons, propositions et dépôts : l'atelier, jamais une version.
    writeFileSync(join(dossierDuProjet(projet), '.git', 'info', 'exclude'), '.*\nnode_modules/\n');
    if (!neuf) await reviser(projet, { par, phrase: 'Version de départ', date: new Date().toISOString() });
  }

  /** Termine une publication interrompue : révision si le projet a bien été écrit, sinon rien ; l'intention est retirée. */
  async function terminer(projet) {
    const fichier = intentionDe(projet);
    if (!existsSync(fichier)) return null;
    const { par, phrase, echecs, date } = JSON.parse(readFileSync(fichier, 'utf8'));
    // Le verrou termine d'abord une écriture du projet laissée en plan.
    const fait = await sousVerrou(dossierDuProjet(projet), { ecrivain: 'studio web' }, () => reviser(projet, { par, phrase, echecs, date }));
    rmSync(fichier, { force: true });
    return fait;
  }

  const analyser = (sortie) => sortie.split('\0').filter(Boolean).map((l) => {
    const [id, nom, courriel, date, echecs, ...phrase] = l.replace(/^\n/, '').split('\u001f');
    return { id, par: { id: courriel.replace(`@${DOMAINE}`, ''), nom }, date: new Date(date).toISOString(), phrase: phrase.join('\u001f'), ...(Number(echecs) ? { echecs: Number(echecs) } : {}) };
  });

  async function connue(projet, id) {
    if (!SHA.test(id) || !existeDepot(projet)) throw new Refus(404, 'version introuvable');
    try { await git(projet, ['merge-base', '--is-ancestor', id, 'HEAD']); } catch { throw new Refus(404, 'version introuvable'); }
    return id;
  }

  /** Contenu d'une version dans un dossier temporaire, le temps de `f(dossier)`. */
  async function avecContenu(projet, id, f) {
    await connue(projet, id);
    const temporaire = mkdtempSync(join(tmpdir(), 'defar-version-'));
    try {
      const contenu = join(temporaire, 'projet');
      mkdirSync(contenu);
      const env = { GIT_INDEX_FILE: join(temporaire, 'index') };
      await git(projet, ['read-tree', id], { env });
      await git(projet, ['checkout-index', '--all', `--prefix=${contenu}/`], { env });
      return await f(contenu);
    } finally { rmSync(temporaire, { recursive: true, force: true }); }
  }

  return {
    preparer,
    terminer,
    avecContenu,
    /**
     * Publie : `ecrire()` écrit le projet et rend vrai si c'est fait. Un changement fait hors du studio depuis la
     * dernière version (atelier d'un développeur) a d'abord la sienne, pour ne pas être attribué à la personne.
     */
    async publier(projet, { par, phrase, echecs = 0 }, ecrire) {
      await terminer(projet);
      await preparer(projet, STUDIO);
      if (await publie(projet)) await sousVerrou(dossierDuProjet(projet), { ecrivain: 'studio web' }, () => reviser(projet, { par: STUDIO, phrase: 'Modifications faites hors du studio', date: new Date().toISOString() }));
      transaction(join(donnees, 'studio'), (tx) => tx.ecrireJson(intentionDe(projet), { par: { id: par.id, nom: par.nom }, phrase, ...(echecs ? { echecs } : {}), date: new Date().toISOString() }), { ecrivain: 'studio web' });
      await ecrire();
      return terminer(projet);
    },
    /** Versions, la plus récente d'abord ; `numero` les compte depuis la première. */
    async lister(projet, { limite = 200 } = {}) {
      if (!existeDepot(projet) || !await publie(projet)) return [];
      const total = Number(await git(projet, ['rev-list', '--count', 'HEAD']));
      const lues = analyser(await git(projet, ['log', '-z', `--max-count=${limite}`, `--format=%H%x1f%an%x1f%ae%x1f%aI%x1f%(trailers:key=${MENTION},valueonly,separator=%x2C)%x1f%s`]));
      return lues.map((v, i) => ({ numero: total - i, ...v }));
    },
    connue,
    async precedente(projet, id) {
      await connue(projet, id);
      return (await git(projet, ['rev-list', '--parents', '--max-count=1', id])).trim().split(' ')[1] ?? null;
    },
  };
}
