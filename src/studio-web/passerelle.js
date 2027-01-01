// Passerelle du Studio Web (docs/conception-studio-web.md, docs/studio-web.md) : connexion, droits, main et projets,
// devant le studio d'un projet, qui n'est pas modifié (un processus par projet, processus.js).
//
// Deux adresses : celle du studio, et celle de l'essai (W7), où une page de l'application conçue ne trouve ni la session
// du studio ni son API. Toute requête passe, dans l'ordre : hôte, session, personne encore admise, appartenance au
// projet, route connue et droit (droits.js), origine de la page pour une écriture, main.
import { execFile } from 'node:child_process';
import { createServer, request } from 'node:http';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { archiverProjet } from '../archive.js';
import { ErreurEdition } from '../edition.js';
import { ecrireModelesDeLOrganisation } from '../modeles-organisation.js';
import { ecrireActeur, ENTETE_ACTEUR } from '../acteur.js';
import { libWfLocale } from '../studio/serveur.js';
import { ESSAI_LOCAL, fichierDuNouveau, PAGE_NOUVELLE } from '../studio/nouveau.js';
import { ecranDeChargement } from '../studio/page.js';
import { creerComptes, defautDuMotDePasse, LONGUEUR_MIN } from './comptes.js';
import { creerConnexion } from './connexion.js';
import { LIBELLES_DROITS, permet, regleDeLaRoute } from './droits.js';
import { creerAdministration } from './administration.js';
import { creerAgentsWeb } from './agents-web.js';
import { creerFabrications } from './fabrications.js';
import { creerMains } from './main.js';
import { accueilEnDeux, pageAccueil, pageEtat, pageImporter, pageNouveau, pageOuverture, POLITIQUE_IMPORT } from './pages-projets.js';
import { pageChange, pageChanger, pageConnexion, pageMessage, pageMotDePasse, POLITIQUE_PAGES } from './pages.js';
import { pageEssai, POLITIQUE_ESSAI } from './page-essai.js';
import { copierModele, MODELES, nommerProjet } from './modeles.js';
import { ancreSure, creerPositions } from './positions.js';
import { creerPublications, lirePhrase } from './publications.js';
import { creerProcessus, environnementDUnProjet } from './processus.js';
import { creerRelais } from './relais-ia.js';
import { creerResumes } from './resumes.js';
import { creerRevisions } from './revisions.js';
import { ouvrirRegistre, Refus } from './registre.js';
import { creerMagasin, ecrireCookie, lireCookies, nomDuCookie } from './sessions.js';

const STUDIO = new URL('../studio/', import.meta.url);
const COOKIE = 'defar-studio';
const COOKIE_CONNEXION = 'defar-connexion';
const COOKIE_ESSAI = 'defar-essai';
/** Fichiers des pages de la passerelle servis aussi sur l'adresse de l'essai. */
const FICHIERS_ESSAI = ['/pages.css', '/theme.js', '/entree.js', '/essai.js'];
const MO = 1024 * 1024;
const EXTRAIRE = fileURLToPath(new URL('./extraire.js', import.meta.url));
const CORPS_MAX = 64 * 1024;
const NOM_MAX = 200;
const TYPES = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', html: 'text/html; charset=utf-8', json: 'application/json; charset=utf-8' };
const SURS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' };
/** En-têtes propres à une liaison, ou que la passerelle est seule à poser : jamais transmis. */
const NON_TRANSMIS = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host', 'cookie', 'set-cookie', 'x-defar-jeton', ENTETE_ACTEUR, 'forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto']);
const transmis = (entetes) => Object.fromEntries(Object.entries(entetes).filter(([k]) => !NON_TRANSMIS.has(k)));

const envoyer = (res, status, corps, type, entetes = {}) => {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...SURS, ...entetes });
  res.end(corps);
};
const json = (res, status, corps, entetes) => envoyer(res, status, JSON.stringify(corps), TYPES.json, entetes);
// « same-origin » : sans lui, l'envoi d'un formulaire de ces pages annoncerait une origine nulle.
const html = (res, status, corps, entetes) => envoyer(res, status, corps, TYPES.html, { 'referrer-policy': 'same-origin', 'content-security-policy': POLITIQUE_PAGES, ...entetes });
const phraseDe = (message) => `${message[0].toUpperCase()}${message.slice(1)}.`;
const renvoyer = (res, adresse, entetes = {}, status = 302) => { res.writeHead(status, { location: adresse, 'cache-control': 'no-store', ...SURS, ...entetes }); res.end(); };

async function lireOctets(req, max = CORPS_MAX, message = 'requête trop volumineuse') {
  // Annoncé trop grand : refusé sans rien lire, et la connexion reste utilisable pour la réponse.
  if (Number(req.headers['content-length']) > max) throw new Refus(413, message);
  const morceaux = [];
  let taille = 0;
  for await (const m of req) {
    taille += m.length;
    if (taille > max) throw new Refus(413, message);
    morceaux.push(m);
  }
  return Buffer.concat(morceaux);
}
const lireCorps = async (req) => (await lireOctets(req)).toString('utf8');

async function lireJson(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Refus(415, 'corps JSON attendu');
  const texte = await lireCorps(req);
  let corps;
  try { corps = JSON.parse(texte || '{}'); } catch { throw new Refus(400, 'corps illisible : du JSON est attendu'); }
  if (!corps || typeof corps !== 'object' || Array.isArray(corps)) throw new Refus(400, 'corps illisible : un objet est attendu');
  return corps;
}

/** Octets d'un dossier de projet, brouillon et fichiers joints compris ; pas l'historique des versions. */
export function tailleDuDossier(dossier) {
  let total = 0;
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    if (e.name === '.git' || e.isSymbolicLink()) continue;
    const chemin = join(dossier, e.name);
    try { total += e.isDirectory() ? tailleDuDossier(chemin) : statSync(chemin).size; } catch (x) { if (x.code !== 'ENOENT') throw x; } // retiré entre-temps
  }
  return total;
}

export function creerPasserelle(config) {
  const { limites } = config;
  const registre = ouvrirRegistre(config);
  const connexion = config.oidc ? creerConnexion(config) : null;
  const comptes = config.comptes ? creerComptes(config) : null;
  const sessions = creerMagasin({ duree: limites.session, inactivite: limites.sessionInactive });
  const sessionsEssai = creerMagasin({ duree: limites.session, inactivite: limites.sessionInactive });
  const billets = creerMagasin({ duree: 60 * 1000 });
  // Les pages ouvertes sur le projet apprennent aussitôt que la main a changé.
  const pousser = (projet, type, donnees) => { for (const f of flux) if (f.projet === projet) f.pousser(type, donnees); };
  const mains = creerMains({ ...config, surChangement: (projet, e) => pousser(projet, 'main', { ...e, demande: registre.demande(projet) }) });
  const libWf = libWfLocale(config.wf);
  if (config.wf && !libWf) throw new Error('DEFAR_WF : wf.js et wf.css introuvables');
  const relais = config.ia ? creerRelais({ ...config, reglages: registre.assistant }) : null;
  // Modèles de cycle de vie de l'organisation : lus par les projets, écrits ici seulement, pour un administrateur.
  const modelesDeCycle = join(config.donnees, 'studio', 'modeles-de-cycle.json');
  const processus = creerProcessus({ dossierDuProjet: registre.dossierDuProjet, catalogue: config.catalogue, wf: config.wf, limites, plafonds: registre.limites, relais, modelesDeCycle });
  const revisions = creerRevisions({ donnees: config.donnees, dossierDuProjet: registre.dossierDuProjet });
  const publications = creerPublications({ registre, revisions, mains, processus, appeler, prevenir: (projet) => pousser(projet, 'contexte', {}) });
  const fabrications = config.fabrique ? creerFabrications({ donnees: config.donnees, dossier: config.fabrique, dossierDuProjet: registre.dossierDuProjet, registre, revisions, processus, appeler, ecrire: ecrireSansGarder, prevenir: (projet) => pousser(projet, 'contexte', {}) }) : null;
  const resumes = creerResumes({ donnees: config.donnees, calculer: resumer });
  const positions = creerPositions(config);
  const flux = new Set(); // flux ouverts : { projet, valide, couper, pousser }
  const files = new Map(); // projet → fin de la dernière écriture

  // Premier lancement : l'administrateur nommé par l'exploitant est admis.
  if (config.administrateur && !registre.personnes().length) registre.admettre({ identifiant: config.administrateur, administrateur: true });

  const controlerFlux = () => { for (const f of flux) if (!f.valide()) { flux.delete(f); f.couper(); } };
  const horloge = setInterval(controlerFlux, limites.controleDesFlux);
  horloge.unref();

  /** Écritures d'un projet, une à la fois : vérifier qu'un brouillon est ouvert et écrire dedans ne se séparent pas. */
  function enFile(projet, f) {
    const suite = (files.get(projet) ?? Promise.resolve()).then(f);
    const fin = suite.catch(() => {}).then(() => { if (files.get(projet) === fin) files.delete(projet); });
    files.set(projet, fin);
    return suite;
  }

  // ---- Accueil : résumé des projets, création

  /** Ce que l'accueil dit d'un projet, demandé à son processus. */
  async function resumer(projet) {
    const cible = await processus.ouvrir(projet);
    const [{ corps: p }, { corps: b }, [v]] = await Promise.all([appeler(cible, 'GET', '/api/projet'), appeler(cible, 'GET', '/api/brouillon'), revisions.lister(projet, { limite: 1 })]);
    const actives = b.etapes.filter((e) => e.statut !== 'annulée');
    const auteurs = (actives.length ? actives : [b.ouvert]).map((e) => e?.acteur).filter(Boolean);
    const par = [...new Map(auteurs.map((a) => [a.id, a])).values()];
    const reprise = actives.find((e) => e.reprise && e.source === 'version');
    return { brouillon: b.ouvert ? { nom: b.ouvert.nom, etapes: actives.length, par, ...(reprise ? { reprise: true } : {}) } : null, version: v ? { numero: v.numero, date: v.date, par: v.par, phrase: v.phrase } : null, erreurs: p.validation.erreurs };
  }

  /** Projets d'une personne avec leur résumé ; les résumés en retard sont refaits, dans un temps borné. */
  async function projetsVus(personne) {
    const siens = registre.projetsDe(personne.id);
    await resumes.aJour(siens.map((p) => p.id));
    return siens.map((p) => ({ ...p, main: mains.lire(p.id), resume: resumes.lire(p.id), demande: registre.demande(p.id) }));
  }

  /** Crée un projet vide, à partir d'un modèle de départ, ou de l'archive ouverte dans le dossier `archive` : jamais publié, un premier brouillon ouvert, et la main à son auteur. */
  async function creerProjet({ libelle, depart = 'vide', modele }, personne, { archive = null, agent = null } = {}) {
    if (!archive && depart !== 'vide' && depart !== 'modele') throw new Refus(400, 'point de départ attendu : vide ou modele');
    if (depart === 'modele' && !Object.hasOwn(MODELES, String(modele))) throw new Refus(400, 'modèle de départ inconnu');
    const p = await registre.creerProjet({ libelle, depart: archive ? 'importe' : depart === 'vide' ? 'vide' : modele, agent }, personne);
    await enFile(p.id, () => revisions.preparer(p.id, personne, { neuf: true }));
    await ecrireDans(p.id, personne, 'modifier', async () => {
      const cible = await processus.ouvrir(p.id);
      const nom = 'Premier brouillon';
      if (archive) {
        nommerProjet(archive, { nom: p.id, libelle: p.libelle });
        return processus.demander(cible.projet, 'repartir', { source: archive, nom, demande: 'Import d\'un fichier', origine: 'archive', acteur: personne });
      }
      if (depart === 'vide') return appeler(cible, 'POST', '/api/brouillon/ouvrir', { nom }, personne);
      const temporaire = mkdtempSync(join(tmpdir(), 'defar-modele-'));
      try {
        copierModele(modele, temporaire, { nom: p.id, libelle: p.libelle });
        return await processus.demander(cible.projet, 'repartir', { source: temporaire, nom, demande: `Modèle de départ : ${MODELES[modele].libelle}`, origine: 'modele', acteur: personne });
      } finally { rmSync(temporaire, { recursive: true, force: true }); }
    });
    agentsWeb.ouvrirLeNouveau(personne.id, p.id);
    await resumes.refaire(p.id);
    return p;
  }

  // ---- Vers le processus d'un projet

  /** Appel de la passerelle elle-même à l'API d'un projet. */
  function appeler({ port, jeton }, methode, chemin, corps, personne = null) {
    return new Promise((ok, ko) => {
      const r = request({ host: '127.0.0.1', port, path: chemin, method: methode, headers: { 'x-defar-jeton': jeton, ...(personne ? { [ENTETE_ACTEUR]: ecrireActeur(personne) } : {}), ...(corps ? { 'content-type': 'application/json' } : {}) } }, (rep) => {
        const morceaux = [];
        rep.on('data', (m) => morceaux.push(m));
        rep.on('error', ko);
        rep.on('end', () => { try { ok({ status: rep.statusCode, corps: JSON.parse(Buffer.concat(morceaux).toString('utf8')) }); } catch (e) { ko(e); } });
      });
      r.on('error', ko);
      r.setTimeout(limites.requete, () => r.destroy(new Error('délai dépassé')));
      r.end(corps ? JSON.stringify(corps) : undefined);
    });
  }

  /**
   * Transmet une requête et sa réponse. `adapter(corps)` change une réponse JSON réussie, `page(texte)` une page. Sans réponse dans le délai, le
   * processus du projet est tué : un calcul sans fin n'arrête que lui, et la requête suivante le relance.
   */
  function transmettre(req, res, { port, jeton = null, projet, chemin, personne = null, adapter = null, page = null, nom = null, valide = null, encadre = false }) {
    return new Promise((fini) => {
      const liberer = processus.occuper(projet);
      let abonne = null;
      let depasse = false;
      const delai = valide ? null : setTimeout(() => { depasse = true; processus.tuer(projet); }, limites.requete);
      const finir = () => { clearTimeout(delai); if (abonne) flux.delete(abonne); liberer(); fini(); };
      const amont = request({ host: '127.0.0.1', port, path: chemin, method: req.method, headers: { ...transmis(req.headers), ...(jeton ? { 'x-defar-jeton': jeton } : {}), ...(personne ? { [ENTETE_ACTEUR]: ecrireActeur(personne) } : {}) } }, (rep) => {
        // L'application à l'essai s'affiche dans le cadre de la page d'essai, de même origine, ou à côté du modèle, dans le
        // studio ; nulle part ailleurs (frame-ancestors l'emporte sur x-frame-options, gardé pour les anciens navigateurs).
        const entetes = { ...transmis(rep.headers), ...SURS, ...(encadre ? { 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': `frame-ancestors 'self' ${config.adresse}` } : {}) };
        if (page && entetes['content-security-policy']) entetes['content-security-policy'] = entetes['content-security-policy'].replace(ESSAI_LOCAL, config.adresseEssai);
        if ((adapter || page) && rep.statusCode < 300) {
          const morceaux = [];
          rep.on('data', (m) => morceaux.push(m));
          rep.on('end', () => {
            delete entetes['content-length'];
            if (page) { res.writeHead(rep.statusCode, entetes); res.end(page(Buffer.concat(morceaux).toString('utf8'))); finir(); return; }
            try { json(res, rep.statusCode, adapter(JSON.parse(Buffer.concat(morceaux).toString('utf8')))); } catch { json(res, 502, { erreur: 'réponse illisible du projet' }); }
            finir();
          });
          return;
        }
        res.writeHead(rep.statusCode, entetes);
        if (valide) {
          res.flushHeaders();
          // La passerelle ajoute ses événements (la main) à ceux du projet, jamais au milieu de l'un d'eux.
          let entier = true;
          const attendent = [];
          const vider = () => { if (entier) for (const m of attendent.splice(0)) res.write(m); };
          rep.on('data', (m) => { entier = m.length >= 2 && m.at(-1) === 10 && m.at(-2) === 10; });
          rep.pipe(res);
          rep.on('data', vider);
          abonne = { projet: nom, valide, couper: () => { amont.destroy(); res.end(); }, pousser: (type, donnees) => { attendent.push(`event: ${type}\ndata: ${JSON.stringify(donnees)}\n\n`); vider(); } };
          flux.add(abonne);
        } else rep.pipe(res);
        rep.once('close', () => { if (!rep.complete) res.destroy(); finir(); });
      });
      amont.on('error', () => {
        if (!res.headersSent) json(res, depasse ? 504 : 503, { erreur: depasse ? 'ce calcul a dépassé le temps permis et a été arrêté ; le brouillon est gardé' : 'le projet a été interrompu : réessayez', code: depasse ? 'delai-depasse' : 'projet-indisponible' });
        else res.destroy();
        finir();
      });
      res.once('close', () => { if (!res.writableFinished) amont.destroy(); });
      req.pipe(amont);
    });
  }

  /** Requête d'un projet, une fois la personne et son appartenance établies. */
  async function servirProjet(req, res, { personne, projet, chemin, recherche, session }) {
    const droit = registre.droit(projet, personne.id);
    if (!droit) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
    if (chemin === PAGE_NOUVELLE) { res.writeHead(302, { location: `/p/${projet}/`, 'cache-control': 'no-store' }); return res.end(); }
    if (chemin === '/') {
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new Refus(405, 'méthode non permise');
      // Un navigateur attend devant une page qui le dit, et la redemande : il patiente alors jusqu'à la réponse.
      if (req.headers['sec-fetch-dest'] === 'document' && !processus.ouvert(projet)?.annonce && !await processus.pretSous(projet, limites.patience)) {
        const o = processus.ouvert(projet);
        if (o) o.annonce = true;
        return html(res, 200, pageOuverture(registre.projet(projet).libelle));
      }
      const cible = await processus.ouvrir(projet);
      resumes.prevoir(projet);
      // Le thème choisi dans le menu du compte s'applique avant le dessin ; l'écran de chargement porte le nom du projet.
      return transmettre(req, res, { ...cible, chemin: '/', page: (texte) => texte.replace('</head>', '  <script src="/theme.js"></script>\n</head>').replace(ecranDeChargement(), () => ecranDeChargement(registre.projet(projet).libelle)) });
    }
    const regle = regleDeLaRoute(req.method, chemin);
    if (!regle || (regle.sansFabrique && fabrications)) throw new Refus(404, 'introuvable');
    if (req.method !== 'GET') verifierOrigine(req);
    if (regle.acte === 'organisation' && personne.administrateur) {
      const { modele } = ecrireModeles(modelesDeCycle, await lireJson(req));
      registre.journaliser('modele-de-cycle', { par: personne, modele });
      const r = await appeler(await processus.ouvrir(projet), 'GET', '/api/modeles-de-cycle', null, personne);
      return json(res, r.status, modelesVus(r.corps, personne));
    }
    if (!permet(droit, regle.acte)) throw new Refus(403, regle.acte === 'publier' ? 'seul un responsable du projet peut publier' : `votre droit sur ce projet (${LIBELLES_DROITS[droit]}) ne permet pas de le modifier`, 'droit-insuffisant');
    const empeche = regle.acte === 'assistant' ? assistantEmpeche(projet, personne) : null;
    if (empeche) throw new Refus(403, empeche, 'assistant-eteint');
    // Le jeton d'adresse du studio local ne sert pas ici : retiré s'il est donné.
    recherche.delete('jeton');
    const suite = recherche.size ? `?${recherche}` : '';
    if (regle.acte === 'lire') {
      if (regle.adapter === 'essai') await processus.placerEssai(projet, personne.id);
      const cible = await processus.ouvrir(projet);
      const version = regle.adapter === 'essai' ? (await revisions.lister(projet, { limite: 1 }))[0] ?? null : null;
      const encoreValide = () => Boolean(sessions.valable(session) && registre.personne(personne.id) && registre.droit(projet, personne.id));
      return transmettre(req, res, {
        ...cible, personne, chemin: `${chemin}${suite}`,
        ...(regle.flux ? { valide: encoreValide, nom: projet } : {}),
        ...(regle.adapter ? { adapter: (corps) => (regle.adapter === 'moteur' ? moteurVu(corps, projet, personne) : regle.adapter === 'modeles' ? modelesVus(corps, personne) : adresseDEssai(corps, { sorte: regle.adapter, personne, projet, cible, version })) } : {}),
      });
    }
    if (chemin === '/api/ressources') exigerPlace(projet, req);
    const phrase = regle.acte === 'publier' ? lirePhrase((await lireJson(req)).phrase) : null;
    prendreLaMain(projet, personne, { garderLaDemande: regle.acte === 'publier' });
    return ecrireDans(projet, personne, regle.acte, async () => {
      const cible = await processus.ouvrir(projet);
      if (regle.version) return livrer(res, { cible, projet, personne, chemin, corps: await lireJson(req), phrase: regle.version[chemin.split('/').at(-1)] });
      if (regle.acte === 'assistant') { relais.noterLanceur(projet, personne.id); registre.journaliser('conversation', { par: personne, projet }); }
      if (regle.acte === 'publier') { const r = await publications.publier(projet, personne, phrase, cible); return json(res, r.status, r.corps); }
      if (regle.brouillon) {
        const etat = await appeler(cible, 'GET', '/api/brouillon');
        if (!etat.corps.ouvert) await appeler(cible, 'POST', '/api/brouillon/ouvrir', { nom: 'Brouillon ouvert depuis le studio' }, personne);
      }
      return transmettre(req, res, { ...cible, personne, chemin: `${chemin}${suite}` });
    });
  }

  /** Raison pour laquelle cette personne ne peut pas lancer l'assistant sur ce projet, ou null. */
  function assistantEmpeche(projet, personne) {
    if (!relais || registre.assistant().coupe) return 'l\'assistant n\'est pas activé sur ce studio';
    if (!registre.assistantPermis(projet, personne.id)) return 'vous n\'êtes pas autorisé à utiliser l\'assistant sur ce projet : demandez à son responsable';
    return relais.epuise(projet);
  }
  const modelesVus = (corps, personne) => ({ ...corps, gere: Boolean(personne.administrateur) });
  const ecrireModeles = (fichier, geste) => {
    try { return ecrireModelesDeLOrganisation(fichier, geste, { ecrivain: 'studio web' }); } catch (e) {
      if (e instanceof ErreurEdition) { const r = new Refus(400, e.message, e.code); r.champ = e.champ; throw r; }
      throw e;
    }
  };
  const assistantActif = () => Boolean(relais) && !registre.assistant().coupe;
  const moteurVu = (corps, projet, personne) => { const raison = assistantEmpeche(projet, personne); return { ...corps, ...(raison ? { disponible: false, raison } : {}) }; };

  /** Prend ou garde la main pour une écriture ; ce qui était demandé à la publication n'est plus ce que l'on relirait. */
  function prendreLaMain(projet, personne, { garderLaDemande = false } = {}) {
    registre.exigerOuvert(projet);
    if (mains.prendre(projet, personne)) registre.journaliser('main-prise', { par: personne, projet });
    if (!garderLaDemande) publications.annuler(projet);
  }

  /** Écriture d'une personne, à son tour : le droit et la main sont revus, une publication interrompue est terminée. */
  const ecrireDans = (projet, personne, acte, f) => enFile(projet, async () => {
    if (!registre.personne(personne.id) || !permet(registre.droit(projet, personne.id), acte)) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
    registre.exigerOuvert(projet);
    mains.prendre(projet, personne);
    await revisions.terminer(projet);
    try { return await f(); } finally { resumes.prevoir(projet); }
  });

  /** Écriture d'un responsable qui ne modifie pas le modèle : la main, prise pour elle, est aussitôt rendue. */
  async function ecrireSansGarder(projet, personne, f) {
    const avait = mains.lire(projet)?.id === personne.id;
    prendreLaMain(projet, personne, { garderLaDemande: true });
    try { return await ecrireDans(projet, personne, 'publier', f); } finally { if (!avait) mains.rendre(projet, personne.id); }
  }

  /** Version livrée préparée ou rouverte : son archive entre dans l'historique du projet, comme une publication. */
  async function livrer(res, { cible, projet, personne, chemin, corps, phrase }) {
    const liberer = processus.occuper(cible.projet);
    try {
      let r = null;
      await revisions.publier(projet, { par: personne, phrase }, async () => { r = await appeler(cible, 'POST', chemin, corps, personne); });
      return json(res, r.status, r.corps);
    } finally { liberer(); }
  }

  /** Réponse de « Essayer » ou des maquettes : l'adresse locale devient un billet à usage unique vers l'adresse d'essai. */
  function adresseDEssai(corps, { sorte, personne, projet, cible, version }) {
    if (sorte === 'essai') {
      // L'essai qui suit le modèle garde son adresse et sa session : rien à rouvrir.
      if (!corps.url) { const sien = cible.projet.essais.get(personne.id); if (sien) Object.assign(sien, { ecrans: corps.ecrans, vu: Date.now() }); return corps; }
      cible.projet.porte = Number(new URL(corps.url).port);
      cible.projet.essais.set(personne.id, { interface: corps.interface, ecrans: corps.ecrans, brouillon: corps.brouillon, version, vu: Date.now() });
    }
    const billet = billets.creer({ personne: personne.id, projet, suite: sorte === 'essai' ? (corps.cote ? '/' : '/__essai') : '/__maquettes/index.html' });
    return { ...corps, url: `${config.adresseEssai}/__entrer?billet=${billet}`, ...(corps.commande ? { commande: 'exportez le projet, puis npm run essayer' } : {}) };
  }

  /** Écriture demandée par une page du studio, et par elle seule : origine exacte, et en-tête qu'un formulaire n'envoie pas. */
  function verifierOrigine(req) {
    if (req.headers.origin !== config.adresse || req.headers['x-defar-jeton'] === undefined) throw new Refus(403, 'requête refusée : elle ne vient pas du studio', 'origine-refusee');
  }

  // ---- Fichiers du client : les mêmes pour tous, sans contenu d'un projet
  function servirFichier(res, chemin) {
    let fichier = null;
    if (chemin === '/chargement.css') fichier = new URL('./chargement.css', STUDIO);
    if (chemin === '/pages.css') fichier = new URL('./pages.css', import.meta.url);
    if (['/entree.js', '/theme.js', '/essai.js', '/administration.js', '/import.js'].includes(chemin)) fichier = new URL(`./client${chemin}`, import.meta.url);
    // Client du studio : les fichiers sont les mêmes pour tous les projets, à une adresse relative à chacun.
    const nouveau = fichierDuNouveau(chemin.replace(/^\/p\/[a-z0-9-]{1,60}(?=\/nouveau\/)/, ''));
    if (nouveau) { envoyer(res, 200, nouveau.octets, nouveau.type, nouveau.entetes); return true; }
    const wf = /^\/wf\/([a-z][a-z.-]*\.(?:js|css))$/.exec(chemin)?.[1];
    if (wf && libWf && existsSync(join(libWf, wf))) fichier = join(libWf, wf);
    if (!fichier) return false;
    envoyer(res, 200, readFileSync(fichier), TYPES[chemin.split('.').pop()], { 'cache-control': 'no-cache' });
    return true;
  }

  // ---- API de la passerelle : compte, projets, membres, main, personnes
  /**
   * Ouvre l'archive reçue dans un dossier temporaire, le temps de `f(dossier, compte rendu)`. Un processus à part, borné
   * en temps et en mémoire, la contrôle ; une seule à la fois pour tout le studio.
   */
  async function avecArchive(req, f) {
    if (!/^application\/zip\b/.test(req.headers['content-type'] ?? '')) throw new Refus(415, 'une archive .zip est attendue');
    const taille = registre.limites().tailleProjet * MO;
    const octets = await lireOctets(req, taille, `ce fichier dépasse la taille permise (${registre.limites().tailleProjet} Mo)`);
    const temporaire = mkdtempSync(join(tmpdir(), 'defar-archive-'));
    try {
      const [archive, dossier] = [join(temporaire, 'recue.zip'), join(temporaire, 'projet')];
      writeFileSync(archive, octets, { mode: 0o600 });
      mkdirSync(dossier);
      const lu = await enFile(' archives', () => new Promise((ok) => {
        execFile(process.execPath, ['--max-old-space-size=512', EXTRAIRE, JSON.stringify({ archive, dossier, catalogue: config.catalogue, taille })], { env: environnementDUnProjet(), timeout: limites.requete, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024 }, (e, sortie) => {
          if (e) console.error(`archive non lue : ${e.signal ?? e.code}`);
          ok(e ? null : JSON.parse(sortie));
        });
      }));
      if (!lu) throw new Refus(422, 'cette archive n\'a pas pu être lue dans les limites permises', 'archive-refusee');
      if (lu.refus) { const r = new Refus(422, lu.refus.message, lu.refus.code); r.details = lu.refus.details; throw r; }
      return await f(dossier, lu.rendu);
    } finally { rmSync(temporaire, { recursive: true, force: true }); }
  }

  /** Archive de la version publiée, ou d'une autre : tout membre peut repartir avec le projet. */
  async function exporter(projet, personne, id) {
    if (!registre.droit(projet, personne.id)) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
    await enFile(projet, async () => { await revisions.terminer(projet); await revisions.preparer(projet); });
    const versions = await revisions.lister(projet, { limite: 10000 });
    const version = id ? versions.find((v) => v.id === id) : versions[0];
    if (!version) throw new Refus(404, id ? 'version introuvable' : 'ce projet n\'a pas encore de version : publiez-le d\'abord');
    const octets = await revisions.avecContenu(projet, version.id, (dossier) => archiverProjet(dossier, projet, { version }));
    registre.journaliser('export', { par: personne, projet, version: version.id, numero: version.numero });
    return { octets, entetes: { 'content-disposition': `attachment; filename="${projet}-${version.date.slice(0, 10)}.zip"` } };
  }

  /** Contrôle une archive sans rien créer ni prendre la main : son contenu et, pour un projet présent, ce qui y changerait. */
  async function controler(req, projet, personne) {
    if (projet) {
      const occupe = await importEmpeche(projet, personne);
      if (occupe) throw occupe;
    }
    return avecArchive(req, async (apres, { ignores, anomalies, contenu }) => {
      if (!projet) return { corps: { contenu, ignores, anomalies } };
      const cible = await processus.ouvrir(projet);
      return { corps: { contenu, ignores, anomalies, ...await processus.demander(cible.projet, 'comparer', { apres, importe: true }) } };
    });
  }

  /** Raison pour laquelle cette personne ne peut pas importer maintenant dans ce projet, ou null ; un droit manquant est jeté. */
  async function importEmpeche(projet, personne) {
    const droit = registre.droit(projet, personne.id);
    if (!droit) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
    if (!permet(droit, 'importer')) throw new Refus(403, 'seul un responsable peut importer dans ce projet', 'droit-insuffisant');
    registre.exigerOuvert(projet);
    const { corps } = await appeler(await processus.ouvrir(projet), 'GET', '/api/brouillon');
    if (corps.ouvert) return new Refus(409, 'un brouillon est en cours dans ce projet', 'brouillon-ouvert');
    const main = mains.lire(projet);
    return main && main.id !== personne.id ? new Refus(409, `${main.nom} a la main sur ce projet`, 'main-prise') : null;
  }

  /** Page « Importer dans ce projet ». */
  async function servirImport(res, projet, personne) {
    const empeche = await importEmpeche(projet, personne);
    const [version] = await revisions.lister(projet, { limite: 1 });
    return html(res, 200, pageImporter({ personne, motDePasse: aUnMotDePasse(personne), projet: registre.projet(projet), version, taille: registre.limites().tailleProjet, empeche: empeche && { code: empeche.code, texte: phraseDe(empeche.message) } }), { 'content-security-policy': POLITIQUE_IMPORT });
  }

  /** Archive importée : un projet neuf, ou un brouillon du projet montré en différences ; jamais un remplacement. */
  async function importer(req, projet, { personne, recherche }) {
    if (!projet) {
      return avecArchive(req, async (source, { fichiers, ignores, anomalies }) => {
        const p = await creerProjet({ libelle: recherche.get('libelle') }, personne, { archive: source });
        registre.journaliser('import', { par: personne, projet: p.id });
        return { status: 201, corps: { ...p, fichiers, ignores, anomalies } };
      });
    }
    const droit = registre.droit(projet, personne.id);
    if (!droit) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
    if (!permet(droit, 'importer')) throw new Refus(403, 'seul un responsable peut importer dans ce projet', 'droit-insuffisant');
    prendreLaMain(projet, personne);
    return avecArchive(req, (source, { fichiers, ignores, anomalies }) => ecrireDans(projet, personne, 'importer', async () => {
      const cible = await processus.ouvrir(projet);
      const nom = 'Import d\'une archive';
      const r = await processus.demander(cible.projet, 'repartir', { source, nom, demande: nom, origine: 'archive', acteur: personne });
      registre.journaliser('import', { par: personne, projet });
      return { status: 201, corps: { ...r, fichiers, ignores, anomalies } };
    }));
  }

  /** Versions d'un projet : liste, changements depuis une autre (la précédente à défaut), et brouillon qui en repart. */
  async function servirVersions(req, [, projet, id, quoi], { personne, recherche }) {
    const droit = registre.droit(projet, personne.id);
    if (!droit) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
    if (!id && req.method === 'GET') {
      await enFile(projet, async () => { await revisions.terminer(projet); await revisions.preparer(projet); });
      return { corps: { versions: await revisions.lister(projet) } };
    }
    if (quoi === 'changements' && req.method === 'GET') {
      if (recherche.get('depuis') === 'brouillon') {
        return revisions.avecContenu(projet, id, async (apres) => {
          const cible = await processus.ouvrir(projet);
          return { corps: { depuis: 'brouillon', ...await processus.demander(cible.projet, 'comparer', { apres }) } };
        });
      }
      const depuis = recherche.get('depuis') ?? await revisions.precedente(projet, id);
      if (!depuis) return { corps: { depuis: null, changements: [] } };
      return revisions.avecContenu(projet, depuis, (avant) => revisions.avecContenu(projet, id, async (apres) => {
        const cible = await processus.ouvrir(projet);
        return { corps: { depuis, ...await processus.demander(cible.projet, 'comparer', { avant, apres }) } };
      }));
    }
    if (quoi === 'repartir' && req.method === 'POST') {
      if (!permet(droit, 'publier')) throw new Refus(403, 'seul un responsable peut repartir d\'une version', 'droit-insuffisant');
      await lireJson(req);
      prendreLaMain(projet, personne);
      return ecrireDans(projet, personne, 'publier', () => revisions.avecContenu(projet, id, async (source) => {
        const cible = await processus.ouvrir(projet);
        const version = (await revisions.lister(projet, { limite: 10000 })).find((v) => v.id === id);
        const demande = `Reprise de la version ${version.numero} : ${version.phrase}`;
        const r = await processus.demander(cible.projet, 'repartir', { source, nom: demande.slice(0, NOM_MAX), demande, acteur: personne });
        registre.journaliser('version-reprise', { par: personne, projet, version: id, numero: version.numero });
        return { status: 201, corps: r };
      }));
    }
    throw new Refus(404, 'introuvable');
  }

  /**
   * Membres d'un projet, par leur nom ; pour un responsable, les personnes admises qu'il peut ajouter et celles qui ont
   * modifié le brouillon. L'identifiant ne sert qu'à lui, et qu'à distinguer deux personnes du même nom.
   */
  async function membresVus(projet, droit) {
    const gere = permet(droit, 'gerer');
    const admises = registre.personnes();
    const homonyme = (nom) => admises.filter((p) => p.nom === nom).length > 1;
    const nommer = ({ id, nom, identifiant }) => ({ id, nom, ...(gere && homonyme(nom) ? { identifiant } : {}) });
    const membres = registre.membres(projet);
    const parNom = (a, b) => a.nom.localeCompare(b.nom, 'fr');
    return {
      membres: membres.map((m) => ({ ...nommer(m), droit: m.droit, assistant: m.assistant })),
      assistantActif: assistantActif(),
      agentsAdmis: agentsWeb.admis(),
      ...(gere ? { admissibles: admises.filter((p) => !membres.some((m) => m.id === p.id)).map(nommer).sort(parNom), auteurs: await publications.auteurs(projet).catch(() => []) } : {}),
    };
  }

  /** Page « Publier », demande de publication, et règle « une autre personne publie ». */
  async function servirPublication(req, [, projet, quoi], personne) {
    const droit = registre.droit(projet, personne.id);
    if (!droit) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
    const exiger = (acte, message) => { if (!permet(droit, acte)) throw new Refus(403, message, 'droit-insuffisant'); };
    const geste = `${req.method} ${quoi}`;
    if (geste === 'GET publication') return { corps: await publications.etat(projet, personne) };
    if (geste === 'POST demande') {
      const phrase = lirePhrase((await lireJson(req)).phrase);
      exiger('modifier', 'votre droit sur ce projet ne permet pas de demander sa publication');
      return ecrireDans(projet, personne, 'modifier', async () => ({ status: 201, corps: { demande: await publications.demander(projet, personne, phrase) } }));
    }
    if (geste === 'DELETE demande') { publications.retirer(projet, personne, droit); return { corps: { retiree: true } }; }
    if (geste === 'POST nom') {
      const { libelle } = await lireJson(req);
      exiger('gerer', 'seul un responsable renomme le projet');
      registre.exigerOuvert(projet);
      const r = registre.renommerProjet(projet, libelle, personne);
      pousser(projet, 'contexte', {});
      return { corps: r };
    }
    if (geste === 'POST reglages') {
      const corps = await lireJson(req);
      exiger('gerer', 'seul un responsable règle la publication du projet');
      registre.exigerOuvert(projet);
      registre.definirReglages(projet, corps, personne);
      pousser(projet, 'contexte', {});
      return { corps: registre.reglages(projet) };
    }
    throw new Refus(405, 'méthode non permise');
  }

  /** Fabrication d'une version à télécharger : tout membre la suit et la télécharge, un responsable la demande. */
  async function servirFabrication(req, [, projet, quoi], { personne, recherche }) {
    const droit = registre.droit(projet, personne.id);
    if (!droit) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
    if (!fabrications) throw new Refus(404, 'introuvable');
    if (req.method === 'GET' && !quoi) return { corps: await fabrications.voir(projet) };
    if (req.method === 'GET' && quoi === 'fichier') return { fichier: fabrications.fichier(projet, recherche.get('version'), personne) };
    if (req.method !== 'POST' || quoi === 'fichier') throw new Refus(405, 'méthode non permise');
    const { version } = await lireJson(req);
    if (!permet(droit, 'publier')) throw new Refus(403, 'seul un responsable du projet peut fabriquer une version ou la déclarer en service', 'droit-insuffisant');
    registre.exigerOuvert(projet);
    const refus = quoi === 'arreter' ? fabrications.arreter(projet, personne) : quoi === 'en-service' ? await fabrications.mettreEnService(projet, personne, version) : await fabrications.demander(projet, personne, version);
    return refus ?? { corps: await fabrications.voir(projet) };
  }

  /** Lien à transmettre à la personne ; il n'est montré qu'ici, une fois. */
  function inviter(p, par) {
    const { secret, jusqua } = comptes.inviter(p.id);
    registre.journaliser('invitation', { par, personne: p.id });
    return { url: `${config.adresse}/invitation?jeton=${secret}`, jusqua };
  }

  /** Ferme les sessions d'une personne, sauf celle qu'elle utilise s'il y en a une. */
  function fermerSessions(id, sauf = null) {
    const gardee = sauf ? sessions.lire(sauf) : null;
    sessions.retirerSi((s) => s.personne === id && s !== gardee);
    sessionsEssai.retirerSi((s) => s.personne === id);
    controlerFlux();
  }

  /** Retire l'accès au studio : session, liens, mains et projets, tout de suite. */
  function retirerAcces(id, par, remplacants) {
    const siens = registre.ecarter(id, par, remplacants);
    comptes?.retirer(id);
    agentsWeb.retirerTout(id);
    fermerSessions(id);
    mains.rendreTout(id);
    controlerFlux();
    for (const p of siens) pousser(p, 'contexte', {});
  }

  /** Admet une personne ; rend son lien si elle choisit son mot de passe ici. */
  function admettre(donnees, par) {
    const p = registre.admettre(donnees, par);
    comptes?.retirer(p.id);
    return { ...p, ...(comptes ? { invitation: inviter(p, par) } : {}) };
  }

  /** Archive ou rouvre un projet, à son tour : une écriture commencée se termine d'abord. */
  const archiver = (projet, archive, par) => enFile(projet, async () => {
    registre.archiver(projet, archive, par);
    const main = mains.lire(projet);
    if (archive && main) mains.rendre(projet, main.id);
    const o = archive && processus.ouvert(projet);
    // Une conversation écrit d'elle-même dans le brouillon : elle s'arrête aussi.
    if (o) await o.pret.then((cible) => appeler(cible, 'POST', '/api/conversation/arreter', {}, par)).catch(() => {});
    pousser(projet, 'contexte', {});
  });

  /** Refuse un fichier joint qui ferait dépasser au projet sa taille permise. */
  function exigerPlace(projet, req) {
    const { tailleProjet } = registre.limites();
    const annonce = Number(req.headers['content-length']);
    if (!Number.isFinite(annonce)) throw new Refus(411, 'taille du fichier attendue');
    if (tailleDuDossier(registre.dossierDuProjet(projet)) + annonce > tailleProjet * MO) {
      const e = new Refus(413, `ce projet a atteint sa taille maximale (${tailleProjet} Mo) : le fichier n'a pas été ajouté, et le reste du brouillon est intact`, 'projet-trop-grand');
      e.details = { tailleMo: tailleProjet };
      throw e;
    }
  }

  /** Ferme la session et rend la main ; rend l'adresse où aller ensuite. */
  async function deconnecter(personne, session) {
    const s = sessions.lire(session);
    sessions.retirer(session);
    mains.rendreTout(personne.id);
    controlerFlux();
    return { url: (s?.jetonIdentite && await connexion?.sortie(s.jetonIdentite)) || `${config.adresse}/`, entetes: { 'set-cookie': ecrireCookie(COOKIE, '', { adresse: config.adresse, duree: 0 }) } };
  }

  async function servirPasserelle(req, chemin, { personne, session, recherche }) {
    const lire = req.method === 'GET';
    if (!lire) verifierOrigine(req);
    const administrer = () => { if (!personne.administrateur) throw new Refus(404, 'introuvable'); };
    if (chemin === '/studio/moi' && lire) return { corps: { ...personne, motDePasse: aUnMotDePasse(personne), organisation: Boolean(connexion) } };
    if (chemin === '/studio/deconnexion' && req.method === 'POST') { const { url, entetes } = await deconnecter(personne, session); return { corps: { url }, entetes }; }
    if (chemin === '/studio/projets' && lire) return { corps: { projets: await projetsVus(personne) } };
    if (chemin === '/studio/projets' && req.method === 'POST') return { status: 201, corps: await creerProjet(await lireJson(req), personne) };
    if (chemin === '/studio/projets/controler' && req.method === 'POST') return controler(req, null, personne);
    if (chemin === '/studio/projets/importer' && req.method === 'POST') return importer(req, null, { personne, recherche });
    // Dépense de l'assistant, en USD : l'administrateur voit les montants par projet, jamais leur contenu.
    if (chemin === '/studio/assistant' && lire) {
      administrer();
      return { corps: relais ? { actif: assistantActif(), modele: relais.modele, plafondMois: relais.plafond(), plafondProjet: config.ia.plafondProjet, depenseMois: relais.depense(), parProjet: relais.parProjet() } : { actif: false } };
    }
    let m = /^\/studio\/projets\/([a-z0-9-]{1,60})\/assistant$/.exec(chemin);
    if (m && lire) {
      if (!registre.droit(m[1], personne.id)) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
      const empeche = assistantEmpeche(m[1], personne);
      return { corps: { actif: assistantActif(), permis: !empeche, ...(empeche ? { raison: empeche } : {}), ...(relais ? { depenseMois: relais.depense(m[1]), plafondProjet: config.ia.plafondProjet } : {}) } };
    }
    m = /^\/studio\/projets\/([a-z0-9-]{1,60})(\/position)?$/.exec(chemin);
    if (m && (m[2] ? req.method === 'POST' : lire)) {
      const droit = registre.droit(m[1], personne.id);
      if (!droit) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
      if (m[2]) { positions.noter(personne.id, m[1], await lireJson(req)); return { corps: { note: true } }; }
      const [version] = await revisions.lister(m[1], { limite: 1 });
      const { autrePersonne } = registre.reglages(m[1]);
      const p = registre.projet(m[1]);
      // Archivé, un projet se lit : les gestes qui l'écriraient ne sont offerts à personne.
      return { corps: { ...p, droit: p.archive ? 'lecteur' : droit, autrePersonne, demande: registre.demande(m[1]), fabrique: Boolean(fabrications), assistant: !p.archive && assistantActif() && registre.assistantPermis(m[1], personne.id), agent: p.archive ? null : agentsWeb.pour(personne.id, m[1]), main: mains.lire(m[1]), version: version ?? null } };
    }
    m = /^\/studio\/projets\/([a-z0-9-]{1,60})\/(archive|importer|controler)$/.exec(chemin);
    if (m && m[2] === 'archive' && lire) return exporter(m[1], personne, recherche.get('version'));
    if (m && m[2] === 'controler' && req.method === 'POST') return controler(req, m[1], personne);
    if (m && m[2] === 'importer' && req.method === 'POST') return importer(req, m[1], { personne, recherche });
    m = /^\/studio\/projets\/([a-z0-9-]{1,60})\/(membres|main)$/.exec(chemin);
    if (m) {
      const [, projet, quoi] = m;
      const droit = registre.droit(projet, personne.id);
      if (!droit) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
      if (lire) return { corps: quoi === 'membres' ? await membresVus(projet, registre.projet(projet).archive ? 'lecteur' : droit) : { main: mains.lire(projet) } };
      if (req.method !== 'POST') throw new Refus(405, 'méthode non permise');
      const corps = await lireJson(req);
      if (quoi === 'membres') {
        if (!permet(droit, 'gerer')) throw new Refus(403, 'seul un responsable gère les membres du projet', 'droit-insuffisant');
        registre.exigerOuvert(projet);
        registre.definirMembre(projet, corps, personne);
        // Devenue lectrice, une personne ne garde pas la main.
        const main = mains.lire(projet);
        if (main && !permet(registre.droit(projet, main.id), 'modifier')) mains.rendre(projet, main.id);
        pousser(projet, 'contexte', {});
        return { corps: await membresVus(projet, registre.droit(projet, personne.id)) };
      }
      if (corps.action === 'rendre') mains.rendre(projet, personne.id);
      else if (corps.action === 'prendre' || corps.action === 'reprendre') {
        const exige = corps.action === 'prendre' ? 'modifier' : 'publier';
        if (!permet(droit, exige)) throw new Refus(403, corps.action === 'prendre' ? 'votre droit sur ce projet ne permet pas de le modifier' : 'seul un responsable peut reprendre la main', 'droit-insuffisant');
        if (corps.action === 'prendre') prendreLaMain(projet, personne);
        else { registre.exigerOuvert(projet); publications.annuler(projet); const avant = mains.reprendre(projet, personne); registre.journaliser('main-reprise', { par: personne, projet, ...(avant ? { a: avant } : {}) }); }
      } else throw new Refus(400, 'action attendue : prendre, rendre ou reprendre');
      return { corps: { main: mains.lire(projet) } };
    }
    m = /^\/studio\/projets\/([a-z0-9-]{1,60})\/(publication|demande|reglages|nom)$/.exec(chemin);
    if (m) return servirPublication(req, m, personne);
    m = /^\/studio\/projets\/([a-z0-9-]{1,60})\/fabrication(?:\/(arreter|en-service|fichier))?$/.exec(chemin);
    if (m) return servirFabrication(req, m, { personne, recherche });
    m = /^\/studio\/projets\/([a-z0-9-]{1,60})\/versions(?:\/([0-9a-f]{40})\/(changements|repartir))?$/.exec(chemin);
    if (m) return servirVersions(req, m, { personne, recherche });
    m = /^\/studio\/projets\/([a-z0-9-]{1,60})\/membres\/(u[0-9a-f]{12})$/.exec(chemin);
    if (m && req.method === 'DELETE') {
      const droit = registre.droit(m[1], personne.id);
      if (!droit) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
      // Chacun peut se retirer d'un projet ; retirer un autre revient au responsable.
      if (m[2] !== personne.id && !permet(droit, 'gerer')) throw new Refus(403, 'seul un responsable gère les membres du projet', 'droit-insuffisant');
      if (m[2] !== personne.id) registre.exigerOuvert(m[1]);
      registre.retirerMembre(m[1], m[2], personne);
      mains.rendre(m[1], m[2]);
      controlerFlux();
      pousser(m[1], 'contexte', {});
      return { corps: { retire: true } };
    }
    if (chemin === '/studio/personnes') {
      administrer();
      if (lire) return { corps: { personnes: registre.personnes() } };
      if (req.method === 'POST') {
        const { identifiant, nom, administrateur } = await lireJson(req);
        return { status: 201, corps: admettre({ identifiant, nom: nom ?? null, administrateur: administrateur === true }, personne) };
      }
    }
    m = /^\/studio\/personnes\/(u[0-9a-f]{12})\/invitation$/.exec(chemin);
    if (m && req.method === 'POST' && comptes) {
      administrer();
      const p = registre.personne(m[1]);
      if (!p) throw new Refus(404, 'personne introuvable');
      return { status: 201, corps: { invitation: inviter(p, personne) } };
    }
    if (chemin === '/studio/mot-de-passe' && req.method === 'POST' && comptes) {
      const { actuel, nouveau } = await lireJson(req);
      await changerMotDePasse(personne, session, typeof actuel === 'string' ? actuel : '', nouveau);
      return { corps: { change: true } };
    }
    m = /^\/studio\/personnes\/(u[0-9a-f]{12})$/.exec(chemin);
    if (m && req.method === 'DELETE') {
      administrer();
      retirerAcces(m[1], personne);
      return { corps: { ecarte: true } };
    }
    throw new Refus(404, 'introuvable');
  }

  const aUnMotDePasse = (personne) => Boolean(comptes?.aUnMotDePasse(personne.id));

  /** Change le mot de passe de la personne connectée ; ses autres sessions se ferment. */
  async function changerMotDePasse(personne, session, actuel, nouveau) {
    if (!await comptes.verifier(personne.identifiant, personne.id, actuel)) throw new Refus(403, 'le mot de passe actuel n\'est pas le bon', 'mot-de-passe-refuse');
    const defaut = defautDuMotDePasse(nouveau, personne);
    if (defaut) throw new Refus(400, `nouveau mot de passe : ${defaut}`, 'mot-de-passe-faible');
    await comptes.changer(personne.id, nouveau);
    registre.journaliser('mot-de-passe-change', { par: personne });
    fermerSessions(personne.id, session);
  }

  /** Page demandée avant la connexion, avec son ancre : une adresse du studio, jamais d'ailleurs. */
  const suiteSure = (v) => {
    try {
      const u = new URL(v ?? '/', config.adresse);
      // Connexion d'un agent : la page de consentement garde la demande de l'agent, qu'elle contrôle elle-même.
      if (u.origin === config.adresse && (u.pathname === '/oauth/autoriser' || u.pathname === '/agents')) return `${u.pathname}${u.pathname === '/agents' ? '' : u.search}`;
      return u.origin === config.adresse && /^\/p\/[a-z0-9-]{1,60}\/$/.test(u.pathname) ? `${u.pathname}${ancreSure(u.hash)}` : '/';
    } catch { return '/'; }
  };

  /** Formulaire d'une page du studio : jamais envoyé depuis un autre site. */
  async function lireFormulaire(req) {
    if (req.headers.origin !== config.adresse) throw new Refus(403, 'formulaire refusé : il ne vient pas du studio', 'origine-refusee');
    if (!/^application\/x-www-form-urlencoded\b/.test(req.headers['content-type'] ?? '')) throw new Refus(415, 'formulaire attendu');
    return new URLSearchParams(await lireCorps(req));
  }

  /** Ouvre la session et mène à la page demandée. */
  function entrer(res, personne, suite, { jetonIdentite = null, vider = [] } = {}) {
    registre.connectee(personne);
    const secret = sessions.creer({ personne: personne.id, jetonIdentite });
    res.writeHead(303, { location: suite, 'cache-control': 'no-store', ...SURS, 'set-cookie': [...vider, ecrireCookie(COOKIE, secret, { adresse: config.adresse })] });
    res.end();
  }

  /** Comptes du studio : page de connexion, et choix du mot de passe par un lien d'invitation. */
  async function servirCompte(req, res, url, secret) {
    const formulaire = req.method === 'POST' ? await lireFormulaire(req) : null;
    if (url.pathname === '/connexion') {
      const suite = suiteSure((formulaire ?? url.searchParams).get('suite'));
      // Une session d'avant, qui ne vaut plus : la page le dit. Se déconnecter retire le cookie, et ne passe pas par là.
      const expiree = formulaire ? formulaire.get('expiree') === '1' : Boolean(secret) && !sessions.valable(secret);
      const afficher = (status, reste = {}) => html(res, status, pageConnexion({ suite, expiree, organisation: Boolean(connexion), ...reste }));
      if (!formulaire) return afficher(200);
      const identifiant = (formulaire.get('identifiant') ?? '').trim().slice(0, 200);
      const refuser = (status, erreur) => { const attente = Math.ceil(comptes.attente(identifiant) / 1000); return afficher(attente ? 429 : status, { identifiant, erreur, attente }); };
      if (!identifiant || !formulaire.get('motDePasse')) return refuser(400, 'Écrivez votre identifiant et votre mot de passe.');
      const personne = registre.parIdentifiant(identifiant);
      try {
        if (!await comptes.verifier(identifiant, personne?.id ?? null, formulaire.get('motDePasse') ?? '')) {
          registre.journaliser('connexion-refusee', personne ? { personne: personne.id } : {});
          return refuser(401, 'Identifiant ou mot de passe incorrect.');
        }
      } catch (e) {
        if (!(e instanceof Refus)) throw e;
        return refuser(e.status, phraseDe(e.message));
      }
      // Écartée pendant le calcul : elle n'entre pas.
      if (!registre.personne(personne.id)) return refuser(401, 'Identifiant ou mot de passe incorrect.');
      sessions.retirer(secret);
      return entrer(res, personne, suite);
    }
    const jeton = (formulaire ?? url.searchParams).get('jeton');
    const invitee = comptes.invitee(jeton);
    const personne = invitee ? registre.personne(invitee) : null;
    const perime = () => html(res, 410, pageMessage('Ce lien ne sert plus', 'Il a déjà servi, a été remplacé, ou date de plus de sept jours.', { adresse: '/connexion', libelle: 'Se connecter' }, 'Si vous avez déjà choisi votre mot de passe, connectez-vous. Sinon, demandez un nouveau lien à l\'administrateur du studio.'));
    if (!personne) return perime();
    const afficher = (status, erreur = null, vises = []) => html(res, status, pageMotDePasse({ personne, jeton, longueur: LONGUEUR_MIN, erreur, vises }));
    if (!formulaire) return afficher(200);
    const motDePasse = formulaire.get('motDePasse') ?? '';
    const defaut = defautDuMotDePasse(motDePasse, personne);
    if (defaut) return afficher(400, `Mot de passe refusé : ${defaut}.`, ['motDePasse']);
    if (motDePasse !== formulaire.get('confirmation')) return afficher(400, 'Les deux saisies sont différentes.', ['confirmation']);
    if (!await comptes.accepter(jeton, motDePasse)) return perime();
    registre.journaliser('mot-de-passe-choisi', { par: personne });
    fermerSessions(personne.id);
    return entrer(res, personne, '/');
  }

  /** Page « Nouveau projet » : formulaire, puis le projet lui-même. */
  async function servirNouveau(req, res, personne) {
    const formulaire = req.method === 'POST' ? await lireFormulaire(req) : null;
    const lu = { nom: formulaire?.get('nom') ?? '', depart: formulaire?.get('depart') ?? 'vide', modele: formulaire?.get('modele') ?? Object.keys(MODELES)[0] };
    const afficher = (status, erreur = null) => html(res, status, pageNouveau({ personne, motDePasse: aUnMotDePasse(personne), taille: registre.limites().tailleProjet, ...lu, erreur }), { 'content-security-policy': POLITIQUE_IMPORT });
    if (!formulaire) return afficher(200);
    if (!lu.nom.trim()) return afficher(400, 'Donnez un nom au projet pour continuer.');
    if (lu.depart === 'importe') return afficher(400, 'L\'import d\'un fichier demande JavaScript dans votre navigateur.');
    let p;
    try { p = await creerProjet({ libelle: lu.nom, depart: lu.depart, modele: lu.modele }, personne); } catch (e) {
      if (!(e instanceof Refus)) throw e;
      return afficher(e.status, phraseDe(e.message));
    }
    res.writeHead(303, { location: `/p/${p.id}/`, 'cache-control': 'no-store', ...SURS });
    return res.end();
  }

  /** Page « Changer mon mot de passe » : formulaire, puis confirmation. */
  async function servirMotDePasse(req, res, url, { personne, session }) {
    const formulaire = req.method === 'POST' ? await lireFormulaire(req) : null;
    if (!aUnMotDePasse(personne)) throw new Refus(404, 'votre compte n\'a pas de mot de passe dans ce studio : il vient de votre organisation');
    const retour = suiteSure((formulaire ?? url.searchParams).get('retour'));
    const afficher = (status, erreur = null, vises = []) => { const attente = Math.ceil(comptes.attente(personne.identifiant) / 1000); return html(res, attente ? 429 : status, pageChanger({ longueur: LONGUEUR_MIN, retour, erreur, vises, attente })); };
    if (!formulaire) return afficher(200);
    const [actuel, nouveau] = [formulaire.get('actuel') ?? '', formulaire.get('motDePasse') ?? ''];
    // Le nouveau d'abord : une faute de frappe n'y compte pas comme un essai manqué de l'actuel.
    if (!actuel) return afficher(400, 'Écrivez votre mot de passe actuel.', ['actuel']);
    const defaut = defautDuMotDePasse(nouveau, personne);
    if (defaut) return afficher(400, `Mot de passe refusé : ${defaut}.`, ['motDePasse']);
    if (nouveau !== formulaire.get('confirmation')) return afficher(400, 'Les deux saisies sont différentes.', ['confirmation']);
    try { await changerMotDePasse(personne, session, actuel, nouveau); } catch (e) {
      if (!(e instanceof Refus)) throw e;
      return afficher(e.status, phraseDe(e.message), ['actuel']);
    }
    return html(res, 200, pageChange(retour));
  }

  /**
   * Reconnexion sur place : la page du studio, restée ouverte avec une saisie, redonne le mot de passe de la personne
   * qui l'a ouverte. Réponse lisible par la page, et mêmes essais comptés qu'à la page de connexion.
   */
  async function reconnecter(req, res, secret) {
    verifierOrigine(req);
    const { identifiant, motDePasse } = await lireJson(req);
    if (typeof identifiant !== 'string' || typeof motDePasse !== 'string' || !motDePasse) throw new Refus(400, 'mot de passe attendu');
    const personne = registre.parIdentifiant(identifiant.trim().slice(0, 200));
    const refuser = (status, erreur, code) => { const attente = Math.ceil(comptes.attente(identifiant) / 1000); return json(res, attente ? 429 : status, { erreur, code: attente ? 'trop-d-essais' : code, ...(attente ? { attente } : {}) }); };
    let bon = false;
    try { bon = await comptes.verifier(identifiant, personne?.id ?? null, motDePasse); } catch (e) {
      if (e.code !== 'trop-d-essais') throw e;
      return refuser(429, e.message);
    }
    if (!bon || !registre.personne(personne.id)) {
      registre.journaliser('connexion-refusee', personne ? { personne: personne.id } : {});
      return refuser(401, 'mot de passe incorrect', 'mot-de-passe-refuse');
    }
    registre.connectee(personne);
    sessions.retirer(secret);
    return json(res, 200, { id: personne.id }, { 'set-cookie': ecrireCookie(COOKIE, sessions.creer({ personne: personne.id, jetonIdentite: null }), { adresse: config.adresse }) });
  }

  /** Connexion par le fournisseur d'identité : départ, puis retour. */
  async function servirConnexion(req, res, url, cookies) {
    const vider = ecrireCookie(COOKIE_CONNEXION, '', { adresse: config.adresse, duree: 0 });
    if (url.pathname !== '/connexion/retour') {
      try {
        const { url: vers, secret } = await connexion.commencer(suiteSure(url.searchParams.get('suite')));
        return renvoyer(res, vers, { 'set-cookie': ecrireCookie(COOKIE_CONNEXION, secret, { adresse: config.adresse, duree: connexion.duree }) });
      } catch (e) {
        console.error(`fournisseur d'identité injoignable : ${e.message}`);
        return html(res, 503, pageMessage('Connexion impossible', 'Le service de connexion de votre organisation ne répond pas. Réessayez dans quelques minutes.', { adresse: url.pathname, libelle: 'Réessayer' }));
      }
    }
    let r = null;
    try { r = await connexion.terminer(cookies.get(nomDuCookie(COOKIE_CONNEXION, config.adresse)), req.url); } catch (e) { console.error(`connexion refusée : ${e.code ?? e.name}`); }
    if (!r) return html(res, 400, pageMessage('Connexion interrompue', 'La connexion n\'a pas abouti, ou a pris trop de temps.', { adresse: '/connexion', libelle: 'Se connecter' }), { 'set-cookie': vider });
    const personne = registre.reconnaitre(r.identite);
    if (!personne) {
      registre.journaliser('connexion-refusee');
      return html(res, 403, pageMessage('Votre compte n\'est pas encore admis', `Votre organisation vous a bien reconnu${r.identite.nom ? `, sous le nom ${r.identite.nom.slice(0, 200)}` : ''}, mais le studio ne vous est pas ouvert.`, { adresse: '/connexion', libelle: 'Revenir à la connexion' }, 'Demandez l\'accès à l\'administrateur du studio, puis revenez ici.'), { 'set-cookie': vider });
    }
    return entrer(res, personne, r.suite, { jetonIdentite: r.jetonIdentite, vider: [vider] });
  }

  const garder = (f, adresse) => async (req, res) => {
    let url;
    const page = () => /\btext\/html\b/.test(req.headers.accept ?? '');
    try {
      try { url = new URL(req.url, adresse); } catch { throw new Refus(400, 'adresse illisible'); }
      if (url.pathname === '/sante') return json(res, 200, { etat: 'ok' });
      if (!url.href.startsWith(`${adresse}/`) || req.headers.host !== new URL(adresse).host) throw new Refus(421, 'hôte refusé');
      return await f(req, res, url);
    } catch (e) {
      const refus = e instanceof Refus || e?.name === 'ErreurEcriture';
      if (!refus) console.error(e);
      const status = e instanceof Refus ? e.status : refus ? 409 : 500;
      const message = refus ? e.message : 'erreur inattendue du studio';
      if (res.headersSent) return res.destroy();
      if (page() && req.connecte) return html(res, status, pageEtat({ ...req.connecte, ...etatDe(e, status, phraseDe(message), url) }));
      if (page()) return html(res, status, pageMessage(status === 404 ? 'Introuvable' : 'Action impossible', phraseDe(message), { adresse: `${config.adresse}/`, libelle: 'Mes projets' }));
      return json(res, status, { erreur: message, ...(e.code && refus ? { code: e.code } : {}), ...(e.details ? { details: e.details } : {}) });
    }
  };

  /** Ce que dit la page d'un refus, à une personne connectée. */
  function etatDe(e, status, phrase, url) {
    const projet = /^\/p\/([a-z0-9-]{1,60})\//.exec(url?.pathname ?? '')?.[1];
    const accueil = (libelle) => ({ adresse: '/', libelle });
    if (e.code === 'projet-introuvable') return { titre: 'Projet introuvable', texte: 'Ce projet n\'existe pas, ou vous n\'en êtes pas membre.', detail: 'Si on vous a envoyé ce lien, demandez à la personne de vous ajouter au projet.', lien: accueil('Aller à mes projets') };
    if (e.code === 'trop-de-projets-ouverts' && projet) {
      const max = registre.limites().projetsOuverts;
      // Un projet au repos cède sa place de lui-même : la limite n'est atteinte que par des projets que quelqu'un regarde.
      return { titre: 'Trop de projets sont ouverts en ce moment', texte: `Le studio garde ${max} projet${max > 1 ? 's' : ''} ouvert${max > 1 ? 's' : ''} à la fois, et cette limite est atteinte. ${registre.projet(projet).libelle} et son brouillon sont intacts.`, detail: 'Une place se libère dès qu\'un projet n\'est plus ouvert chez personne. Réessayez dans quelques minutes.', lien: accueil('Retourner à mes projets') };
    }
    if (e.code === 'projet-indisponible' && projet) return { titre: 'Le projet n\'a pas pu s\'ouvrir', texte: 'Vos saisies enregistrées sont gardées.', detail: 'Réessayez ; si cela se répète, prévenez l\'administrateur du studio.', lien: { adresse: url.pathname, libelle: 'Réessayer' } };
    return { titre: status === 404 ? 'Introuvable' : 'Action impossible', texte: status === 404 ? 'Cette page n\'existe pas, ou elle ne vous est pas ouverte.' : phrase, lien: accueil('Aller à mes projets') };
  }

  /** « Mes projets » : si les résumés se font attendre, l'en-tête et un squelette partent d'abord. */
  async function servirAccueil(res, personne) {
    const motDePasse = aUnMotDePasse(personne);
    const lecture = projetsVus(personne).then((projets) => pageAccueil({ personne, motDePasse, projets, position: positions.lire(personne.id) }));
    let t;
    const vite = await Promise.race([lecture, new Promise((ok) => { t = setTimeout(ok, limites.patience, null); })]).finally(() => clearTimeout(t));
    if (vite) return html(res, 200, vite);
    const { debut, suite } = accueilEnDeux(personne, motDePasse);
    res.writeHead(200, { 'content-type': TYPES.html, 'cache-control': 'no-store', ...SURS, 'referrer-policy': 'same-origin', 'content-security-policy': POLITIQUE_PAGES });
    res.write(debut);
    return res.end(suite(await lecture));
  }

  const studio = createServer(garder(async (req, res, url) => {
    const chemin = url.pathname;
    if ((req.method === 'GET' || req.method === 'HEAD') && servirFichier(res, chemin)) return undefined;
    if (await agentsWeb.servirPublic(req, res, url)) return undefined;
    const cookies = lireCookies(req.headers.cookie);
    if (comptes && (req.method === 'GET' || req.method === 'POST') && (chemin === '/connexion' || chemin === '/invitation')) return servirCompte(req, res, url, cookies.get(nomDuCookie(COOKIE, config.adresse)));
    if (connexion && req.method === 'GET' && ['/connexion', '/connexion/organisation', '/connexion/retour'].includes(chemin)) return servirConnexion(req, res, url, cookies);
    const secret = cookies.get(nomDuCookie(COOKIE, config.adresse));
    if (comptes && req.method === 'POST' && chemin === '/studio/reconnexion') return reconnecter(req, res, secret);
    const session = sessions.lire(secret);
    const personne = session ? registre.personne(session.personne) : null;
    if (!personne) {
      if (req.method === 'GET' && chemin === '/oauth/autoriser') return renvoyer(res, `/connexion?suite=${encodeURIComponent(`${chemin}${url.search}`)}`);
      if (req.method === 'GET' && (chemin === '/' || chemin === '/agents' || chemin.startsWith('/administration') || chemin === '/mot-de-passe' || chemin === '/nouveau' || chemin.startsWith('/importer/') || /^\/p\/[^/]+\/(nouveau\/)?$/.test(chemin))) return renvoyer(res, `/connexion?suite=${encodeURIComponent(chemin)}`);
      throw new Refus(401, 'votre session est terminée : rechargez la page pour vous reconnecter', 'session-terminee');
    }
    req.connecte = { personne, motDePasse: aUnMotDePasse(personne) };
    if (chemin === '/' && req.method === 'GET') {
      return servirAccueil(res, personne);
    }
    if (/^\/administration(\/|$)/.test(chemin) && (req.method === 'GET' || req.method === 'POST')) return administration.servir(req, res, url, personne);
    if (chemin === '/oauth/autoriser' && (req.method === 'GET' || req.method === 'POST')) return agentsWeb.servirAutorisation(req, res, url, personne);
    if (chemin === '/agents' && (req.method === 'GET' || req.method === 'POST')) return agentsWeb.servirPage(req, res, url, personne);
    if (chemin === '/nouveau' && (req.method === 'GET' || req.method === 'POST')) return servirNouveau(req, res, personne);
    const vers = /^\/importer\/([a-z0-9-]{1,60})$/.exec(chemin)?.[1];
    if (vers && req.method === 'GET') return servirImport(res, vers, personne);
    if (chemin === '/deconnexion' && req.method === 'POST') {
      await lireFormulaire(req);
      const { url: vers, entetes } = await deconnecter(personne, secret);
      res.writeHead(303, { location: vers, 'cache-control': 'no-store', ...SURS, ...entetes });
      return res.end();
    }
    if (chemin === '/mot-de-passe' && (req.method === 'GET' || req.method === 'POST')) return servirMotDePasse(req, res, url, { personne, session: secret });
    if (chemin.startsWith('/studio/')) {
      const r = await servirPasserelle(req, chemin, { personne, session: secret, recherche: url.searchParams });
      if (r.octets) return envoyer(res, 200, r.octets, 'application/zip', r.entetes);
      if (r.fichier) {
        // Une application pèse plus de cent Mo : lue et envoyée au fil de l'eau.
        res.writeHead(200, { 'content-type': 'application/zip', 'content-length': r.fichier.taille, 'content-disposition': `attachment; filename="${r.fichier.nom}"`, 'cache-control': 'no-store', ...SURS });
        return pipeline(createReadStream(r.fichier.chemin), res, () => {});
      }
      return json(res, r.status ?? 200, r.corps, r.entetes);
    }
    const m = /^\/p\/([a-z0-9-]{1,60})(\/.*)$/.exec(chemin);
    if (!m) throw new Refus(404, 'introuvable');
    return servirProjet(req, res, { personne, projet: m[1], chemin: m[2], recherche: url.searchParams, session: secret });
  }, config.adresse));

  const essai = createServer(garder(async (req, res, url) => {
    if (req.method === 'GET' && FICHIERS_ESSAI.includes(url.pathname) && servirFichier(res, url.pathname)) return undefined;
    if (url.pathname === '/__entrer' && req.method === 'GET') {
      const billet = billets.consommer(url.searchParams.get('billet'));
      if (!billet) throw new Refus(403, 'ce lien ne sert qu\'une fois et pendant une minute : relancez l\'essai depuis le studio', 'billet-perime');
      const { suite, ...session } = billet;
      return renvoyer(res, suite, { 'set-cookie': ecrireCookie(COOKIE_ESSAI, sessionsEssai.creer(session), { adresse: config.adresseEssai }) });
    }
    const secret = lireCookies(req.headers.cookie).get(nomDuCookie(COOKIE_ESSAI, config.adresseEssai));
    const session = sessionsEssai.lire(secret);
    if (!session || !registre.personne(session.personne) || !registre.droit(session.projet, session.personne)) throw new Refus(403, 'relancez l\'essai depuis le studio', 'essai-ferme');
    const o = processus.ouvert(session.projet);
    if (url.pathname.startsWith('/wf/') && servirFichier(res, url.pathname)) return undefined;
    if (url.pathname.startsWith('/__maquettes/') && req.method === 'GET' && o) {
      const cible = await o.pret;
      return transmettre(req, res, { ...cible, chemin: `/m/${cible.jeton}/${url.pathname.slice('/__maquettes/'.length)}` });
    }
    const sien = o?.essais.get(session.personne);
    if (sien) sien.vu = Date.now();
    const projet = `${config.adresse}/p/${session.projet}/`;
    if (url.pathname === '/__essai/quitter' && req.method === 'POST') {
      if (req.headers.origin !== config.adresseEssai) throw new Refus(403, 'requête refusée : elle ne vient pas de l\'essai', 'origine-refusee');
      if (sien) { o.essais.delete(session.personne); await processus.demander(o, 'quitterEssai', { personne: session.personne }); }
      sessionsEssai.retirer(secret);
      return json(res, 200, { projet }, { 'set-cookie': ecrireCookie(COOKIE_ESSAI, '', { adresse: config.adresseEssai, duree: 0 }) });
    }
    if (url.pathname === '/__essai' && req.method === 'GET') {
      if (!sien) return html(res, 404, pageMessage('L\'essai est arrêté', 'Il s\'arrête après un moment sans activité. Rien n\'est perdu dans le projet : relancez l\'essai depuis celui-ci.', { adresse: projet, libelle: 'Revenir au projet' }));
      return html(res, 200, pageEssai({ libelle: registre.projet(session.projet).libelle, ...sien }), { 'content-security-policy': POLITIQUE_ESSAI });
    }
    if (!sien) throw new Refus(404, 'l\'essai est arrêté : relancez-le depuis le studio', 'essai-ferme');
    // « Pourquoi ? » : une correction demandée depuis l'essai est une écriture de la personne, avec son droit et la main.
    if (req.method === 'POST' && ['/api/essai/corriger', '/api/essai/annuler'].includes(url.pathname)) {
      const dire = (status, detail, code) => json(res, status, { type: 'about:blank', title: 'Le studio n\'a pas fait ce changement', status, code, detail, errors: [] });
      if (req.headers.origin !== config.adresseEssai) return dire(403, 'requête refusée : elle ne vient pas de l\'essai', 'origine-refusee');
      const personne = registre.personne(session.personne);
      if (!permet(registre.droit(session.projet, personne.id), 'modifier')) return dire(403, 'votre droit sur ce projet ne permet pas de le modifier', 'droit-insuffisant');
      const qui = /^Basic\s+(.+)$/i.exec(req.headers.authorization ?? '')?.[1];
      const demande = { ...await lireJson(req), personne: qui ? Buffer.from(qui, 'base64').toString('utf8').split(':')[0] : null };
      try {
        prendreLaMain(session.projet, personne);
        const r = await ecrireDans(session.projet, personne, 'modifier', async () => appeler(await processus.ouvrir(session.projet), 'POST', url.pathname, demande, personne));
        return r.status < 300 ? json(res, r.status, r.corps) : dire(r.status, r.corps.erreur ?? 'le studio n\'a pas pu faire ce changement', r.corps.code);
      } catch (e) { if (!(e instanceof Refus)) throw e; return dire(e.status, e.message, e.code); }
    }
    return transmettre(req, res, { port: o.porte, projet: o, personne: { id: session.personne, nom: '' }, encadre: true, chemin: `${url.pathname}${url.search}` });
  }, config.adresseEssai));

  const administration = creerAdministration({
    registre, comptes, relais, ia: config.ia, agents: { admis: () => agentsWeb.admis(), lister: () => agentsWeb.lister(), retirer: (id, par) => agentsWeb.retirer(id, par) }, html, renvoyer, lireFormulaire, aUnMotDePasse, inviter, admettre, retirerAcces, archiver, taille: (id) => tailleDuDossier(registre.dossierDuProjet(id)),
    // L'assistant apparaît ou disparaît aussitôt dans les pages ouvertes.
    prevenirTous: () => { for (const p of new Set([...flux].map((f) => f.projet))) pousser(p, 'contexte', {}); },
  });

  /** Appel d'un outil par un agent extérieur, dans le processus du projet. Proposer se fait à son tour, sans prendre la main : le brouillon ne change pas. Avec l'application d'office, il change : la main est prise pour la personne, puis rendue si elle ne l'avait pas ; si une autre l'a, la proposition attend. */
  async function executerPourUnAgent(projet, personne, ecrit, donnees) {
    const lancer = async () => processus.demander((await processus.ouvrir(projet)).projet, 'agent', donnees);
    if (!ecrit) return lancer();
    return enFile(projet, async () => {
      if (!registre.personne(personne.id) || !permet(registre.droit(projet, personne.id), 'modifier')) throw new Refus(404, 'projet introuvable', 'projet-introuvable');
      registre.exigerOuvert(projet);
      const { tailleProjet } = registre.limites();
      if (tailleDuDossier(registre.dossierDuProjet(projet)) > tailleProjet * MO) throw new Refus(413, `ce projet a atteint sa taille maximale (${tailleProjet} Mo)`, 'projet-trop-grand');
      await revisions.terminer(projet);
      if (!donnees.office) return lancer();
      const avait = mains.lire(projet)?.id === personne.id;
      try { mains.prendre(projet, personne); } catch (e) {
        if (!(e instanceof Refus)) throw e;
        donnees.office = { ...donnees.office, empeche: e.message };
        return lancer();
      }
      try {
        const r = await lancer();
        // Ce qui était demandé à la publication n'est plus ce que l'on relirait.
        if (r.appliquee || (donnees.outil === 'annuler' && !r.erreur)) publications.annuler(projet);
        return r;
      } finally { if (!avait) mains.rendre(projet, personne.id); resumes.prevoir(projet); }
    });
  }
  const agentsWeb = creerAgentsWeb({ config, registre, html, json, renvoyer, lireOctets, lireFormulaire, aUnMotDePasse, executer: executerPourUnAgent, creerProjet: (demande, personne, agent) => creerProjet(demande, personne, { agent }) });

  const ecouter = (serveur, port) => new Promise((ok, ko) => { serveur.once('error', ko); serveur.listen(port, config.hote, () => ok(serveur.address().port)); });
  const arreter = (serveur) => new Promise((ok) => { serveur.close(ok); serveur.closeAllConnections(); });

  return {
    registre,
    processus,
    resumes,
    async demarrer() { await relais?.demarrer(); return { port: await ecouter(studio, config.port), portEssai: await ecouter(essai, config.portEssai) }; },
    async fermer() {
      clearInterval(horloge);
      fabrications?.fermer();
      mains.fermer();
      await Promise.all([arreter(studio), arreter(essai)]);
      await Promise.all(files.values());
      await resumes.fermer();
      await processus.fermer();
      await relais?.fermer();
    },
  };
}
