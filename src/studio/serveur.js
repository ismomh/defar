// Studio de l'analyste (docs/studio.md, « Ce qui est fait ») : un serveur HTTP local qui montre le projet
// et les propositions (de l'assistant par le serveur MCP, ou saisies ici), et où l'analyste décide.
// node:http sans framework ; la page est servie telle quelle, sans étape de construction, et dessinée
// avec les composants wf (CDN à la version du registre, ou copie locale).
//
// Sécurité minimale : écoute sur 127.0.0.1 seulement, en-tête Host vérifié (contre le rebond DNS), jeton
// aléatoire par lancement exigé par toute l'API (en-tête X-Defar-Jeton, ou ?jeton= dans l'adresse) ; le flux
// poussé (GET /api/flux, Server-Sent Events) n'accepte que l'en-tête ou un ticket à usage unique (flux.js).
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession, resumerProjet } from '../assistant/outils.js';
import { appliquerOperations, ErreurEdition } from '../edition.js';
import { validerEspace } from '../espace.js';
import { empreinteEspace } from '../assistant/propositions.js';
import { masquerProposition } from '../assistant/scenarios.js';
import { changementsDuBrouillon, etapeCourante, historiqueBrouillons } from '../assistant/brouillon.js';
import { creerMoteurIA } from '../assistant/moteurs/index.js';
import { AIDES_MODES, LIBELLES_MODES, MODES } from '../assistant/outils-mcp.js';
import { ConversationEnCours, creerConversations } from './conversation.js';
import { vuesEtat, vuesMetier } from './vues.js';
import { apercuEcran, apercuUtilisateur } from './apercu.js';
import { decrireElement, ElementInconnu } from './modele.js';
import { etatDuBesoin, jouerLesScenarios } from './besoin.js';
import { CDN_WF } from '../maquettes/index.js';
import { pageStudio, politiqueStudio } from './page.js';
import { nomFichierRevue, pageDeRevue, POLITIQUE } from './revue.js';
import { creerDiffuseur, creerTickets, creerVeille } from './flux.js';
import { decrireLieu, lecteurEspace } from '../lieux.js';
import { etatDesCapacites } from '../capacites.js';
import { lireCatalogueDisponible } from '../projet.js';
import { tableDesTypes } from '../operations-types.js';

const ICI = new URL('.', import.meta.url);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const TAILLE_MAX = 2 * 1024 * 1024;

/**
 * Empreinte qui décide si les scénarios joués valent encore : le modèle sans le besoin (requirements.json),
 * qui ne change pas le comportement (confirmer une hypothèse ne rend pas les résultats caducs).
 */
const empreinteDuJeu = (espace) => empreinteEspace({ fichiers: new Map([...espace.fichiers].filter(([f]) => f !== 'requirements.json')) });

const fermerServeur = (s) => {
  const ferme = new Promise((ok) => s.close(ok));
  s.closeAllConnections?.();
  return ferme;
};

class ErreurHttp extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Dossier d'une copie locale de wf (contient wf.js et wf.css, à la racine ou dans lib/), ou null. */
export function libWfLocale(dossier) {
  if (!dossier) return null;
  const d = resolve(dossier);
  return [join(d, 'lib'), d].find((x) => existsSync(join(x, 'wf.js')) && existsSync(join(x, 'wf.css'))) ?? null;
}

/** Fichier d'un dossier servi, sans sortir du dossier ; null si absent. */
function fichierSous(racine, relatif) {
  let rel;
  try { rel = decodeURIComponent(relatif); } catch { return null; }
  const chemin = normalize(join(racine, rel));
  if (chemin !== racine && !chemin.startsWith(racine + sep)) return null;
  if (!existsSync(chemin)) return null;
  const final = statSync(chemin).isDirectory() ? join(chemin, 'index.html') : chemin;
  return existsSync(final) ? final : null;
}

/** Résumé du projet pour la page : modules, fonctionnalités, entités, rôles, et état de validation. */
async function resumerPourLaPage(espace, session) {
  const r = resumerProjet(espace);
  const app = espace.fichiers.get('app.json') ?? {};
  const modules = Object.entries(r.modules).map(([nom, m]) => ({
    nom,
    label: espace.fichiers.get(`modules/${nom}/module.json`)?.label ?? nom,
    entites: Object.entries(m.entites).map(([e, d]) => ({ nom: e, label: d.label, attributs: Object.keys(d.attributs).length, relations: Object.keys(d.relations).length })),
    enumerations: m.enumerations,
    fonctionnalites: Object.entries(m.fonctionnalites).map(([f, d]) => ({
      nom: f, label: espace.fichiers.get(`modules/${nom}/features/${f}/feature.json`)?.label ?? f, ecrans: d.fichiers.filter((x) => x.startsWith('screens/')).length,
    })),
    roles: Object.entries(m.roles).map(([ro, d]) => ({ nom: ro, label: d.label, fonctionnalites: d.fonctionnalites })),
    // Cycles de vie (fichiers de type « workflow » des fonctionnalités, comme les vues du modèle) : libellé et
    // nombre d'états, pour la vue d'ensemble et le compteur du menu.
    cycles: Object.entries(m.fonctionnalites).flatMap(([f, d]) => d.fichiers.filter((x) => /^[^/]+\.json$/.test(x)).map((x) => [f, x, espace.fichiers.get(`modules/${nom}/features/${f}/${x}`)]))
      .filter(([, , w]) => w?.type === 'workflow').map(([f, x, w]) => ({
        fonctionnalite: f, nom: x.slice(0, -5), label: w.label ?? f, etats: new Set([w.initial, ...[].concat(w.final ?? []), ...(w.transitions ?? []).flatMap((t) => [...[].concat(t.from ?? []), t.to])].filter(Boolean)).size,
      })),
    // Automatismes : éléments typés autres que les workflows (traitements planifiés, services externes…), pour
    // le compteur du menu (l'entrée n'apparaît que s'il y en a).
    automatismes: Object.entries(m.fonctionnalites).flatMap(([f, d]) => d.fichiers.filter((x) => /^[^/]+\.json$/.test(x) && !/^(feature|rules|scenarios|subscriptions)\.json$/.test(x)).map((x) => [f, x, espace.fichiers.get(`modules/${nom}/features/${f}/${x}`)]))
      .filter(([, , d]) => typeof d?.type === 'string' && d.type !== 'workflow').map(([f, x, d]) => ({ fonctionnalite: f, nom: x.slice(0, -5), type: d.type, label: d.label ?? x.slice(0, -5) })),
  }));
  const exigences = espace.fichiers.get('requirements.json');
  const { valide, anomalies, releve } = await validerEspace(espace);
  // Capacités (docs/conception-capacites.md, décision 6 et section 9) : la carte « Capacités du projet », les vues
  // et les opérations des types des seules capacités activées (déclarées dans modules.catalog).
  const disponibles = lireCatalogueDisponible(espace.catalogue);
  const declares = new Set((app.modules?.catalog ?? []).map((c) => c?.name));
  const typesActifs = new Set([...declares].flatMap((n) => disponibles[n]?.elementTypes ?? []));
  const operationsTypes = [...tableDesTypes(espace.catalogue).operations.values()]
    .filter((o) => declares.has(o.module))
    .map((o) => ({ nom: o.nom, label: o.label ?? o.nom, module: o.module, type: o.type, capacite: disponibles[o.module]?.activation?.label ?? null }));
  const brouillon = session.brouillon();
  return {
    cible: session.cible(),
    brouillon: brouillon ? { id: brouillon.id, nom: brouillon.nom, ouvert: brouillon.ouvert, propositions: brouillon.propositions, etapes: (brouillon.etapes ?? []).filter((e) => e.statut !== 'annulée').length } : null,
    // Besoin (requirements.json) : compteurs du menu et de la vue d'ensemble ; null sans besoin décrit.
    besoin: exigences ? {
      exigences: (exigences.requirements ?? []).length,
      hypotheses: (exigences.assumptions ?? []).length,
      aConfirmer: (exigences.assumptions ?? []).filter((h) => (h.status ?? 'toConfirm') === 'toConfirm').length,
    } : null,
    app: { nom: app.name ?? null, label: app.label ?? app.name ?? null, version: app.version ?? null, catalogue: (app.modules?.catalog ?? []).map((c) => c.name) },
    modules,
    capacites: etatDesCapacites({ app, releve, disponibles }),
    differees: releve.differees.length,
    // Portées sans effet (relevé du cloisonnement, docs/conception-cloisonnement.md) : rôle à portée qui ne touche
    // aucune entité cloisonnée ; la portée demande pourtant la capacité d'exécution dataScope/1.
    porteesSansEffet: (releve.porteesSansEffet ?? []).map(({ role, scope, fichier }) => ({ role, scope, fichier })),
    // Vues du groupe « Modèle » qu'une capacité activée fournit : le menu masque les autres quand le modèle
    // n'en décrit aucun élément (interface.js, itemsMenu).
    vues: { cycles: typesActifs.has('workflow'), automatismes: [...typesActifs].some((t) => t !== 'workflow') },
    operationsTypes,
    validation: {
      valide,
      erreurs: anomalies.filter((a) => a.gravite === 'erreur').length,
      avertissements: anomalies.filter((a) => a.gravite !== 'erreur').length,
      anomalies: anomalies.map(({ gravite, code, fichier, chemin, message }) => ({ gravite, code, fichier, chemin, message, lieu: decrireLieu(fichier, chemin, lecteurEspace(espace)) })),
    },
  };
}

/**
 * Crée le studio d'un projet. Rend { serveur (non démarré), jeton, fermer }.
 * Options : catalogue, wf (dossier d'une copie locale de wf ; sinon le CDN à la version du registre),
 * jeton (imposé, pour les tests), moteur (nom du moteur d'IA : claude-code, api, simule, ou un objet
 * moteur ; défaut DEFAR_MOTEUR, sinon claude-code), optionsMoteur, limites ({ dureeMax (s), coutMax (USD) }).
 */
export function creerStudio(dossier, { catalogue, wf = null, jeton = randomBytes(18).toString('base64url'), moteur = null, optionsMoteur = {}, limites = {}, flux: optionsFlux = {} } = {}) {
  const session = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'studio' });
  // Flux poussé : la veille ne tourne que tant qu'une page au moins est abonnée.
  let veille = null;
  const diffuseur = creerDiffuseur({ ...optionsFlux, surAbonnes: (n) => { if (n && !veille.active()) veille.demarrer(); else if (!n) veille.arreter(); } });
  veille = creerVeille(dossier, { catalogue, publier: (type, donnees) => diffuseur.publier(type, donnees) });
  const tickets = creerTickets();
  const signaler = (type, donnees) => {
    diffuseur.publier('conversation', { type, ...donnees });
    // Une proposition de l'IA, ou la fin de la conversation : les statuts des propositions ont pu changer.
    if (type === 'propositions' || type === 'fin') veille.verifier();
  };
  const conversations = creerConversations({ session, catalogue, moteur: creerMoteurIA(moteur, optionsMoteur), limites, signaler });
  let jeu = null; // derniers scénarios joués : { empreinte, date, resultats, … }
  const libLocale = libWfLocale(wf);
  if (wf && !libLocale) throw new Error(`wf.js et wf.css introuvables dans ${resolve(wf)} (ni dans son dossier lib/)`);
  const baseWf = libLocale ? '/wf/' : CDN_WF;
  const jetonOctets = Buffer.from(jeton);
  const temporaires = [];
  let maquettes = null; // { dossier, url }
  let essai = null; // { serveur, adresse }

  const jetonValide = (v) => typeof v === 'string' && v.length === jeton.length && timingSafeEqual(Buffer.from(v), jetonOctets);

  async function lireCorps(req) {
    const morceaux = [];
    let taille = 0;
    for await (const m of req) {
      taille += m.length;
      if (taille > TAILLE_MAX) throw new ErreurHttp(413, 'requête trop volumineuse');
      morceaux.push(m);
    }
    const texte = Buffer.concat(morceaux).toString('utf8');
    if (!texte.trim()) return {};
    try { return JSON.parse(texte); } catch { throw new ErreurHttp(400, 'corps illisible : du JSON est attendu'); }
  }

  /** Génère les maquettes wf du projet tel qu'il est, dans un dossier temporaire servi sous /m/<jeton>/. */
  async function genererMaquettes() {
    const { genererMaquettes: generer } = await import('../maquettes/index.js');
    const { fichiers, avertissements } = await generer({ dossier: session.espace.dossier, catalogue, wf: libLocale ? { mode: 'url', base: '/wf/' } : { mode: 'cdn' } });
    const sortie = mkdtempSync(join(tmpdir(), 'defar-studio-maquettes-'));
    temporaires.push(sortie);
    for (const f of fichiers) {
      await mkdir(dirname(join(sortie, f.chemin)), { recursive: true });
      await writeFile(join(sortie, f.chemin), f.contenu);
    }
    if (maquettes) rmSync(maquettes.dossier, { recursive: true, force: true });
    maquettes = { dossier: sortie, url: `/m/${jeton}/index.html` };
    return { url: maquettes.url, pages: fichiers.filter((f) => f.chemin.endsWith('.html')).length, avertissements };
  }

  /** Lance (ou relance, pour suivre le modèle) l'aperçu du moteur de référence sur un port libre. */
  async function lancerEssai() {
    const [{ demarrer }, { creerServeur, ecouter }] = await Promise.all([import('../execution/demarrage.js'), import('../execution/serveur.js')]);
    const { api, modele } = await demarrer(session.espace.dossier, { catalogue });
    const parDefaut = new URL('../../clients/web/dist', ICI);
    const statique = existsSync(parDefaut) ? fileURLToPath(parDefaut) : null;
    if (essai) await fermerServeur(essai.serveur);
    const { serveur, adresse } = await ecouter(creerServeur(api, { statique }), { port: 0, hote: '127.0.0.1' });
    essai = { serveur, adresse };
    // La commande vise ce qui est essayé : le brouillon ouvert (sa copie de travail), sinon le projet.
    const brouillon = session.brouillon();
    return { url: adresse, interface: Boolean(statique), application: modele.app.label, ...(brouillon ? { brouillon: brouillon.id } : {}), commande: `npm run essayer -- ${session.espace.dossier}${catalogue ? ` --catalogue ${catalogue}` : ''}` };
  }

  /** Vues métier d'une proposition : enregistrées à sa décision, sinon calculées sur l'espace courant. */
  function vuesDe(id, indices = null) {
    const p = session.proposition(id);
    if (p.vues && (indices === null || p.statut !== 'en attente')) return p.vues;
    const ops = p.operations.filter((_, i) => indices === null || indices.includes(i)).map(({ pourquoi, hypothese, ...op }) => op);
    const espace = session.actualiser();
    try {
      const { espace: apres } = appliquerOperations(espace, ops);
      return { ...vuesMetier(espace, apres), ...(p.statut !== 'en attente' ? { sur: 'état courant' } : {}) };
    } catch (e) {
      return { entites: [], workflows: [], ecrans: [], droits: [], indisponible: `les opérations ne s'appliquent plus à l'état courant (${e.message})` };
    }
  }

  /**
   * « Ce que verra l'utilisateur » d'une proposition en attente, pour les lignes retenues (toutes sans
   * `indices`) et un persona du jeu d'essai. Les derniers aperçus sont gardés (même état, mêmes lignes, même persona).
   */
  const apercus = new Map();
  async function apercuDe(id, indices, persona, { noeuds = false } = {}) {
    const p = session.proposition(id);
    if (p.statut !== 'en attente') return { indisponible: 'la proposition est décidée : l\'aperçu ne porte que sur une proposition en attente' };
    const espace = session.actualiser();
    const cle = JSON.stringify([empreinteEspace(espace), id, indices, persona, noeuds]);
    if (apercus.has(cle)) return apercus.get(cle);
    const ops = p.operations.filter((_, i) => indices === null || indices.includes(i)).map(({ pourquoi, hypothese, ...op }) => op);
    let r;
    try {
      const { espace: apres } = appliquerOperations(espace, ops);
      r = await apercuUtilisateur(apres, vuesMetier(espace, apres), { catalogue, persona, noeuds });
    } catch (e) {
      r = { indisponible: `les lignes retenues ne s'appliquent pas à l'état courant (${e.message})` };
    }
    apercus.set(cle, r);
    if (apercus.size > 8) apercus.delete(apercus.keys().next().value);
    return r;
  }

  /**
   * Groupe « Modèle » : vues de l'état seul du modèle actuel (projet, ou brouillon ouvert), gardées tant que
   * l'espace ne change pas ; aperçu d'un écran pour un persona (huit gardés, par empreinte de l'espace).
   */
  let modeleCache = null; // { cle, vues }
  function vuesDuModele() {
    const espace = session.actualiser();
    const brouillon = session.brouillon();
    const cle = JSON.stringify([empreinteEspace(espace), brouillon?.id ?? null]);
    if (modeleCache?.cle !== cle) modeleCache = { cle, vues: vuesEtat(espace) };
    return { cible: brouillon ? 'brouillon' : 'projet', brouillon: brouillon ? { id: brouillon.id, nom: brouillon.nom } : null, ...modeleCache.vues };
  }
  const apercusModele = new Map();
  async function apercuDuModele(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const ecran = { module: q.get('module'), fonctionnalite: q.get('fonctionnalite'), ecran: q.get('ecran') };
    if (Object.values(ecran).some((v) => !v || !/^[A-Za-z0-9_-]{1,120}$/.test(v))) throw new ErreurHttp(400, 'écran attendu : module, fonctionnalite et ecran dans l\'adresse');
    const espace = session.actualiser();
    const persona = q.get('persona') || null;
    const cle = JSON.stringify([empreinteEspace(espace), ecran, persona]);
    if (apercusModele.has(cle)) return apercusModele.get(cle);
    const r = await apercuEcran(espace, ecran, { catalogue, persona });
    apercusModele.set(cle, r);
    if (apercusModele.size > 8) apercusModele.delete(apercusModele.keys().next().value);
    return r;
  }

  /**
   * « Demander une revue » d'une proposition en attente : une page HTML autonome, en lecture seule (revue.js),
   * enregistrée sous <projet>/.defar/revues/<proposition>-<horodatage>.html ; la proposition est notée « en
   * revue » dans le registre (attribut `revue`, elle reste acceptable ou refusable). La page reprend la
   * proposition entière : lignes (scénarios tenus à l'écart masqués), vues métier, et « Ce que verra
   * l'utilisateur » pour chaque persona du jeu d'essai qui voit un écran touché.
   */
  const DOSSIER_REVUES = join(session.dossier, '.defar', 'revues');
  const NOM_REVUE = /^p\d+-[0-9TZ-]+\.html$/;
  async function demanderRevue(id) {
    const p = session.proposition(id);
    if (p.statut !== 'en attente') throw new ErreurHttp(409, `la proposition ${id} est ${p.statut} : seule une proposition en attente se met en revue`);
    const espace = session.actualiser();
    const { espace: apres } = appliquerOperations(espace, p.operations.map(({ pourquoi, hypothese, ...op }) => op));
    const proposition = masquerProposition(p, espace, apres);
    const vues = vuesDe(id, null);
    const premier = await apercuDe(id, null, null);
    const apercusPersonas = [];
    let personasSansEcran = [];
    if (!premier.indisponible && premier.touches) {
      personasSansEcran = premier.personas.filter((x) => !x.visibles).map((x) => x.label);
      for (const persona of premier.personas.filter((x) => x.visibles)) {
        const apercu = await apercuDe(id, null, persona.id, { noeuds: true });
        if (!apercu.indisponible) apercusPersonas.push({ persona, apercu });
      }
    }
    const app = espace.fichiers.get('app.json') ?? {};
    await mkdir(DOSSIER_REVUES, { recursive: true });
    let date = new Date().toISOString();
    let nom = nomFichierRevue(id, date);
    let html = null;
    for (let essai = 0; ; essai += 1) {
      html = pageDeRevue({ app: { label: app.label ?? app.name ?? null, nom: app.name ?? null }, proposition, vues, apercus: apercusPersonas, apercuIndisponible: premier.indisponible ?? null, personasSansEcran, date });
      try {
        await writeFile(join(DOSSIER_REVUES, nom), html, { flag: 'wx' });
        break;
      } catch (e) {
        if (e.code !== 'EEXIST' || essai > 20) throw e;
        // Deux demandes dans la même milliseconde : l'horodatage suivant.
        date = new Date(Date.parse(date) + 1).toISOString();
        nom = nomFichierRevue(id, date);
      }
    }
    const revue = await session.demanderRevue(id, { date, fichier: nom });
    return { status: 201, corps: { fichier: nom, chemin: `.defar/revues/${nom}`, taille: Buffer.byteLength(html), revue, proposition: session.proposition(id) } };
  }

  /** Retour d'un relecteur (texte libre, auteur), saisi par l'analyste dans la revue. */
  async function noterRetour(id, corps) {
    const auteur = typeof corps.auteur === 'string' ? corps.auteur.trim() : '';
    const texte = typeof corps.texte === 'string' ? corps.texte.trim() : '';
    if (!auteur || !texte) throw new ErreurHttp(400, 'retour incomplet : l\'auteur et le texte du retour sont attendus');
    if (auteur.length > 120) throw new ErreurHttp(400, 'auteur trop long (120 caractères au plus)');
    if (texte.length > 5000) throw new ErreurHttp(400, 'retour trop long (5 000 caractères au plus)');
    session.proposition(id);
    const revue = await session.noterRetour(id, { auteur, texte });
    return { revue, proposition: session.proposition(id) };
  }

  /** Décision de l'analyste sur une hypothèse : une proposition de source « analyste », acceptée aussitôt. */
  async function deciderHypothese(identifiant, action, motif) {
    const h = (session.actualiser().fichiers.get('requirements.json')?.assumptions ?? []).find((x) => x.id === identifiant);
    if (!h) throw new ErreurEdition(`l'hypothèse « ${identifiant} » n'existe pas`);
    const op = action === 'confirmer'
      ? { op: 'confirmerHypothese', identifiant, pourquoi: motif || 'confirmée par l\'analyste' }
      : { op: 'rejeterHypothese', identifiant, ...(motif ? { motif } : {}), pourquoi: motif || 'rejetée par l\'analyste' };
    const p = await session.proposer({ demande: `${action === 'confirmer' ? 'Confirmer' : 'Rejeter'} l'hypothèse ${identifiant} : « ${h.text} »`, perimetre: [{ application: true }], operations: [op] }, { source: 'analyste' });
    const r = await session.accepter(p.id, null);
    return { proposition: p.id, ...r };
  }

  /** Lignes retenues passées dans l'adresse (?indices=0,2 ; vide : aucune) ; null si absentes (toutes). */
  function indicesDe(req) {
    const v = new URL(req.url, 'http://127.0.0.1').searchParams.get('indices');
    if (v === null) return null;
    const indices = v.split(',').filter((x) => x.trim() !== '').map(Number);
    if (indices.some((i) => !Number.isInteger(i) || i < 0)) throw new ErreurHttp(400, 'indices illisibles : des entiers séparés par des virgules sont attendus');
    return indices;
  }

  async function api(methode, chemin, req) {
    if (methode === 'GET' && chemin === '/api/projet') return resumerPourLaPage(session.actualiser(), session);
    if (methode === 'GET' && chemin === '/api/propositions') return session.propositions();
    if (methode === 'POST' && chemin === '/api/propositions') {
      const entree = await lireCorps(req);
      const p = await session.proposer(entree, { source: 'studio' });
      return { status: 201, corps: session.proposition(p.id) };
    }
    let m = /^\/api\/propositions\/(p\d+)$/.exec(chemin);
    if (methode === 'GET' && m) return session.proposition(m[1]);
    m = /^\/api\/propositions\/(p\d+)\/vues$/.exec(chemin);
    if (methode === 'GET' && m) return vuesDe(m[1], indicesDe(req));
    m = /^\/api\/propositions\/(p\d+)\/apercu$/.exec(chemin);
    if (methode === 'GET' && m) {
      session.proposition(m[1]);
      return apercuDe(m[1], indicesDe(req), new URL(req.url, 'http://127.0.0.1').searchParams.get('persona') || null);
    }
    m = /^\/api\/propositions\/(p\d+)\/(revue|retours)$/.exec(chemin);
    if (methode === 'POST' && m) {
      const corps = await lireCorps(req);
      return m[2] === 'revue' ? demanderRevue(m[1]) : noterRetour(m[1], corps);
    }
    m = /^\/api\/revues\/([^/]+)$/.exec(chemin);
    if (methode === 'GET' && m) {
      if (!NOM_REVUE.test(m[1]) || !existsSync(join(DOSSIER_REVUES, m[1]))) throw new ErreurHttp(404, 'revue introuvable');
      return { status: 200, corps: await readFile(join(DOSSIER_REVUES, m[1])), fichier: m[1] };
    }
    m = /^\/api\/propositions\/(p\d+)\/(accepter|refuser)$/.exec(chemin);
    if (methode === 'POST' && m) {
      const corps = await lireCorps(req);
      if (m[2] === 'refuser') return session.refuser(m[1]);
      // Les vues métier sont figées avant l'écriture : après, l'état « avant » n'existe plus.
      const indices = corps.indices ?? null;
      const vues = session.proposition(m[1]).statut === 'en attente' && (indices === null || Array.isArray(indices)) ? vuesDe(m[1], indices) : null;
      const resultat = await session.accepter(m[1], indices, { brouillon: corps.brouillon === true });
      if (vues && !vues.indisponible) session.noter(m[1], { vues });
      return { ...resultat, proposition: session.proposition(m[1]) };
    }
    // ---- Modèle actuel (groupe « Modèle » du menu)
    if (methode === 'GET' && chemin === '/api/modele') return vuesDuModele();
    if (methode === 'GET' && chemin === '/api/modele/apercu') return apercuDuModele(req);
    // ---- Conversation avec l'assistant (moteur d'IA)
    if (methode === 'GET' && chemin === '/api/moteur') return { ...conversations.moteur, limites: conversations.limites, modes: MODES.map((mode) => ({ mode, libelle: LIBELLES_MODES[mode], aide: AIDES_MODES[mode] })), ...(await conversations.disponibilite()) };
    if (methode === 'GET' && chemin === '/api/conversation') return { conversation: conversations.courante() };
    if (methode === 'GET' && chemin === '/api/conversations') return conversations.lister();
    if (methode === 'POST' && chemin === '/api/conversation') {
      const corps = await lireCorps(req);
      try {
        // Élément visé (« Proposer un changement » depuis une vue du modèle) : retrouvé dans le modèle actuel.
        const element = corps.element === undefined || corps.element === null ? null : decrireElement(session.actualiser(), corps.element);
        return { status: 202, corps: { conversation: await conversations.demarrer({ demande: corps.demande, suite: corps.suite === true, element, mode: corps.mode }) } };
      } catch (e) {
        if (e instanceof ElementInconnu) throw new ErreurHttp(400, e.message);
        if (e instanceof ConversationEnCours) throw new ErreurHttp(409, e.message);
        throw new ErreurHttp(e instanceof TypeError ? 400 : 503, e.message);
      }
    }
    if (methode === 'POST' && chemin === '/api/conversation/arreter') {
      await lireCorps(req);
      return { conversation: conversations.arreter() ?? conversations.courante() };
    }
    // ---- Brouillon
    if (methode === 'GET' && chemin === '/api/brouillon') {
      const fiche = session.brouillon();
      const validation = fiche ? await validerEspace(session.actualiser()) : null;
      return {
        ouvert: fiche,
        etapes: fiche?.etapes ?? [],
        etape: fiche ? etapeCourante(fiche) : null,
        changements: fiche ? changementsDuBrouillon(session.dossier, { catalogue }).map(({ resume, nature, bloc }) => ({ resume, nature, bloc })) : [],
        validation: validation ? { valide: validation.valide, erreurs: validation.anomalies.filter((a) => a.gravite === 'erreur').length, avertissements: validation.anomalies.filter((a) => a.gravite !== 'erreur').length } : null,
        historique: historiqueBrouillons(session.dossier),
      };
    }
    if (methode === 'POST' && chemin === '/api/brouillon/revenir') {
      const corps = await lireCorps(req);
      // L'assistant travaille sur le brouillon pendant une conversation : le changer sous lui fausserait ses
      // propositions (préparées sur un état qui disparaît). On attend la fin de la conversation.
      // La vérification est refaite dans la file des décisions : le retour peut y attendre une acceptation, le
      // temps qu'une conversation démarre.
      const garde = () => {
        if (conversations.enCours()) throw new ErreurHttp(409, 'une conversation de l\'assistant est en cours sur le brouillon : attendez sa fin ou arrêtez-la avant de revenir en arrière');
      };
      garde();
      return session.revenirBrouillon(corps.etape, { garde });
    }
    m = /^\/api\/brouillon\/(ouvrir|publier|abandonner)$/.exec(chemin);
    if (methode === 'POST' && m) {
      const corps = await lireCorps(req);
      if (m[1] === 'ouvrir') return session.ouvrirBrouillon(typeof corps.nom === 'string' ? corps.nom : undefined);
      // L'aperçu lancé sur le brouillon ne suit plus rien une fois celui-ci publié ou abandonné : il est arrêté.
      const arreterEssai = async () => { if (essai) { await fermerServeur(essai.serveur); essai = null; } };
      if (m[1] === 'publier') {
        try {
          const r = await session.publierBrouillon();
          await arreterEssai();
          return r;
        } catch (e) {
          if (e.anomalies) throw Object.assign(new ErreurHttp(409, e.message), { anomalies: e.anomalies });
          throw e;
        }
      }
      const fiche = await session.abandonnerBrouillon(typeof corps.motif === 'string' ? corps.motif : undefined);
      await arreterEssai();
      return fiche;
    }
    // ---- Besoin, hypothèses, scénarios
    if (methode === 'GET' && chemin === '/api/besoin') {
      const espace = session.actualiser();
      return etatDuBesoin(espace, jeu && jeu.empreinte === empreinteDuJeu(espace) ? jeu : null);
    }
    if (methode === 'POST' && chemin === '/api/scenarios/jouer') {
      const corps = await lireCorps(req);
      const espace = session.actualiser();
      const empreinte = empreinteDuJeu(espace);
      const r = await jouerLesScenarios(espace, { scenario: typeof corps.scenario === 'string' ? corps.scenario : undefined });
      // Un seul scénario rejoué complète les résultats précédents du même état du modèle.
      const resultats = corps.scenario && jeu?.empreinte === empreinte ? new Map([...jeu.resultats, ...r.resultats]) : r.resultats;
      jeu = { ...r, resultats, empreinte, date: new Date().toISOString() };
      return etatDuBesoin(espace, jeu);
    }
    m = /^\/api\/hypotheses\/([A-Za-z][A-Za-z0-9-]*)\/(confirmer|rejeter)$/.exec(chemin);
    if (methode === 'POST' && m) {
      const corps = await lireCorps(req);
      return deciderHypothese(m[1], m[2], typeof corps.motif === 'string' && corps.motif.trim() ? corps.motif.trim() : null);
    }
    if (methode === 'POST' && chemin === '/api/flux/ticket') {
      await lireCorps(req);
      return tickets.emettre();
    }
    if (methode === 'POST' && chemin === '/api/maquettes') return genererMaquettes();
    if (methode === 'POST' && chemin === '/api/essayer') return lancerEssai();
    throw new ErreurHttp(404, `ressource inconnue : ${methode} ${chemin}`);
  }

  const envoyer = (res, status, corps, type = TYPES['.json'], entetes = {}) => {
    const contenu = typeof corps === 'string' || Buffer.isBuffer(corps) ? corps : JSON.stringify(corps);
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...entetes });
    res.end(contenu);
  };

  const serveur = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      const hote = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(hote)) throw new ErreurHttp(403, 'hôte refusé');
      const chemin = url.pathname;
      if (chemin === '/api/flux') {
        // EventSource n'envoie pas d'en-tête : la page présente un ticket à usage unique (POST /api/flux/ticket).
        // Le jeton lui-même n'est pas accepté dans l'adresse d'une connexion durable.
        if (req.method !== 'GET') throw new ErreurHttp(405, 'méthode non permise');
        if (!jetonValide(req.headers['x-defar-jeton']) && !tickets.consommer(url.searchParams.get('ticket'))) throw new ErreurHttp(401, 'ticket absent, expiré ou déjà utilisé : demandez-en un (POST /api/flux/ticket)');
        if (!diffuseur.accepte()) throw new ErreurHttp(503, 'trop de flux ouverts, ou studio en cours d\'arrêt');
        return diffuseur.abonner(req, res);
      }
      if (chemin.startsWith('/api/')) {
        // Opérations, migrations et résumés des types du catalogue : chargés une fois, avant toute requête.
        await session.types();
        if (!jetonValide(req.headers['x-defar-jeton'] ?? url.searchParams.get('jeton'))) throw new ErreurHttp(401, 'jeton absent ou invalide : ouvrez le studio par l\'adresse affichée à son lancement');
        if (req.method === 'POST' && !/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new ErreurHttp(415, 'corps JSON attendu (content-type: application/json)');
        let r;
        try { r = await api(req.method, chemin, req); } finally {
          // Une écriture du studio (même refusée en partie) : les pages abonnées en sont averties sans attendre.
          if (req.method === 'POST' && chemin !== '/api/flux/ticket') veille.verifier();
        }
        // Page de revue exportée : un fichier à télécharger (jamais rendue dans l'origine du studio).
        if (r?.fichier && Buffer.isBuffer(r.corps)) {
          res.writeHead(200, { 'content-type': TYPES['.html'], 'content-disposition': `attachment; filename="${r.fichier}"`, 'content-security-policy': POLITIQUE, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
          return res.end(r.corps);
        }
        if (r && typeof r === 'object' && 'status' in r && 'corps' in r) return envoyer(res, r.status, r.corps);
        return envoyer(res, 200, r);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErreurHttp(405, 'méthode non permise');
      if (chemin === '/' || chemin === '/index.html') return envoyer(res, 200, pageStudio({ baseWf }), TYPES['.html'], { 'content-security-policy': politiqueStudio({ baseWf }) });
      if (chemin === '/studio.js' || chemin === '/studio.css' || chemin === '/interface.js') return envoyer(res, 200, readFileSync(new URL(`.${chemin}`, ICI)), TYPES[extname(chemin)]);
      if (chemin.startsWith('/wf/') && libLocale) {
        const f = fichierSous(libLocale, chemin.slice(4));
        if (f) return envoyer(res, 200, readFileSync(f), TYPES[extname(f)] ?? 'application/octet-stream');
      }
      const mq = /^\/m\/([^/]+)\/(.*)$/.exec(chemin);
      if (mq && maquettes && jetonValide(mq[1])) {
        const f = fichierSous(maquettes.dossier, mq[2] || 'index.html');
        if (f) return envoyer(res, 200, readFileSync(f), TYPES[extname(f)] ?? 'application/octet-stream');
      }
      throw new ErreurHttp(404, 'introuvable');
    } catch (e) {
      if (e instanceof ErreurHttp) return envoyer(res, e.status, { erreur: e.message, ...(e.anomalies ? { anomalies: e.anomalies } : {}) });
      if (e instanceof ErreurEdition) return envoyer(res, 400, { erreur: e.message, indice: e.indice ?? null });
      if (e?.name === 'ProjetInvalide') return envoyer(res, 409, { erreur: e.message, anomalies: e.anomalies });
      return envoyer(res, 500, { erreur: e.message });
    }
  });

  return {
    serveur,
    jeton,
    session,
    conversations,
    flux: diffuseur,
    veille,
    async fermer() {
      conversations.arreter();
      await conversations.attendre().catch(() => {});
      // Les pages abonnées reçoivent « fin », puis leur flux est terminé : rien ne reste ouvert.
      diffuseur.fermer();
      veille.arreter();
      if (essai) await fermerServeur(essai.serveur);
      await fermerServeur(serveur);
      for (const d of temporaires) rmSync(d, { recursive: true, force: true });
    },
  };
}

/** Démarre le studio sur 127.0.0.1 ; rend { adresse (avec le jeton), port, fermer, … }. */
export async function demarrerStudio(dossier, { port = 0, ...options } = {}) {
  const studio = creerStudio(dossier, options);
  await new Promise((ok, ko) => { studio.serveur.once('error', ko); studio.serveur.listen(port, '127.0.0.1', ok); });
  const ouvert = studio.serveur.address().port;
  return { ...studio, port: ouvert, base: `http://127.0.0.1:${ouvert}`, adresse: `http://127.0.0.1:${ouvert}/?jeton=${studio.jeton}` };
}
