// Agents extérieurs dans la passerelle (docs/conception-agents-mcp.md) : l'adresse MCP, la connexion d'un agent par OAuth,
// la page « Agents connectés » de chacun, et les droits de chaque appel. Un agent agit au nom de la personne qui l'a
// connecté : jamais plus qu'elle, jamais dans un projet qu'elle ne lui a pas ouvert, sans publier, et sans accepter, sauf ce
// qu'elle l'a autorisé à appliquer d'office (docs/conception-application-d-office.md).
import { readFileSync } from 'node:fs';
import { creerOutilsAgent, descriptionsPourAgent, executerPourAgent, INSTRUCTIONS_AGENT, QUI_PROPOSENT, PROJET_CREER, SANS_PROJET } from '../assistant/outils-agent.js';
import { chargerTableDesTypes } from '../operations-types.js';
import { ACCES_MAX, creerAgents, DUREE_CLE, nomDAgent } from './agents.js';
import { permet } from './droits.js';
import { repondre } from './mcp.js';
import { MODELES } from './modeles.js';
import { creerOAuth, PORTEE } from './oauth.js';
import { pageAgents, pageAutoriser, pageRetour } from './pages-agents.js';
import { Refus } from './registre.js';
import { creerMagasin } from './sessions.js';

const MO = 1024 * 1024;
const MINUTE = 60 * 1000;
const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const phrase = (t) => `${t[0].toUpperCase()}${t.slice(1)}.`;

/**
 * `executer(projet, personne, ecrire, donnees)` appelle un outil dans le processus d'un projet ; il revoit les droits à
 * son tour ; `creerProjet({ libelle, depart, modele }, personne, agent)` crée comme le ferait la personne.
 * `config.lireDocumentDAgent` et `config.appelsParMinute` ne servent qu'aux tests.
 */
export function creerAgentsWeb({ config, registre, html, json, renvoyer, lireOctets, lireFormulaire, aUnMotDePasse, executer, creerProjet }) {
  const agents = creerAgents(config, { journaliser: registre.journaliser });
  const oauth = creerOAuth({ adresse: config.adresse, agents, lireDocumentDe: config.lireDocumentDAgent });
  const codes = creerMagasin({ duree: 2 * MINUTE });
  const appelsMax = config.appelsParMinute ?? 120;
  const compteurs = new Map(); // accès → { depuis, appels }
  const lus = new Set(); // « accès projet jour » : une lecture se note une fois par jour

  const admis = () => !registre.agents().coupe;
  /** Un agent entre dans un projet si la personne en est responsable, ou autorisée à utiliser l'assistant. */
  const permis = (projet, personne) => { const droit = registre.droit(projet, personne); return droit && (droit === 'responsable' || registre.assistantPermis(projet, personne)) ? droit : null; };
  const projetsPossibles = (personne) => registre.projetsDe(personne).map((p) => ({ ...p, permis: Boolean(permis(p.id, personne)) }));
  /** Projets d'un accès encore ouverts à la personne, avec ce que l'agent peut y faire. */
  const projetsDe = (acces) => registre.projetsDe(acces.personne).filter((p) => acces.projets.includes(p.id) && permis(p.id, acces.personne))
    .map((p) => ({ ...p, ecrire: acces.ecrire && !p.archive && permet(p.droit, 'modifier') }));

  // ---- Appels d'outils
  /** Crée un projet au nom de la personne, si elle a ouvert ses prochains projets à cet agent. */
  async function creer(acces, personne, { nom, modele }) {
    const refuser = (texte) => ({ texte, erreur: true });
    if (!acces.ecrire || !acces.suivants) return refuser(`cet agent ne peut pas créer de projet : la personne le permet sur ${config.adresse}/agents, « Changer », avec « Mes prochains projets » et « Lire et proposer ». Elle n'a pas à reconnecter l'agent`);
    if (typeof nom !== 'string') return refuser('nom : le nom du projet est attendu');
    if (modele !== undefined && !Object.hasOwn(MODELES, String(modele))) return refuser(`modele inconnu : ${Object.keys(MODELES).join(', ')}, ou rien pour un projet vide`);
    // Un agent réessaie volontiers : le même nom deux fois est une reprise, pas un second projet.
    const cle = (t) => t.trim().replace(/\s+/g, ' ').toLowerCase();
    const deja = registre.projetsDe(personne.id).find((p) => !p.archive && cle(p.libelle) === cle(nom));
    if (deja) return refuser(acces.projets.includes(deja.id) ? `la personne a déjà un projet de ce nom : « ${deja.id} ». Travaillez dedans, ou donnez un autre nom` : 'la personne a déjà un projet de ce nom, fermé à cet agent : donnez un autre nom, ou demandez-lui de l\'ouvrir');
    let p;
    try { p = await creerProjet({ libelle: nom, ...(modele === undefined ? {} : { depart: 'modele', modele }) }, personne, acces.nom); } catch (e) {
      if (!(e instanceof Refus)) throw e;
      return refuser(e.message);
    }
    return { texte: JSON.stringify({ projet: p.id, nom: p.libelle, adresse: `${config.adresse}/p/${p.id}/`, contenu: modele === undefined ? 'un premier module et un rôle « utilisateur », rien d\'autre' : `le modèle « ${MODELES[modele].libelle} »`, aFaire: 'Lisez le projet, puis proposez le modèle. Donnez l\'adresse à la personne.' }), erreur: false };
  }

  async function appeler(acces, personne, nom, entree) {
    const siens = projetsDe(acces);
    if (nom === 'projets_lister') {
      const projets = siens.map((p) => ({ projet: p.id, nom: p.libelle, droit: !p.ecrire ? 'lire seulement' : acces.office ? 'lire, proposer et appliquer' : 'lire et proposer', ...(p.archive ? { archive: true } : {}), adresse: `${config.adresse}/p/${p.id}/` }));
      return { texte: JSON.stringify({ projets, ...(projets.length ? {} : { message: `aucun projet ouvert à cet agent : la personne les choisit sur ${config.adresse}/agents` }) }), erreur: false };
    }
    if (nom === PROJET_CREER) return creer(acces, personne, entree);
    if (!descriptionsPourAgent({ ecrire: true, office: true }).some((o) => o.name === nom)) return null;
    const refuser = (texte) => ({ texte, erreur: true });
    if ((QUI_PROPOSENT.includes(nom) || nom === 'operations_lire') && !acces.ecrire) return refuser(`cet accès permet de lire, pas de proposer : la personne peut le changer sur ${config.adresse}/agents`);
    if (nom === 'annuler' && !acces.office) return refuser('cet agent ne peut pas annuler une proposition : la personne le fait dans le studio, page « Brouillon »');
    if (SANS_PROJET.includes(nom)) {
      await chargerTableDesTypes(config.catalogue);
      return executerPourAgent(creerOutilsAgent({}, { catalogue: config.catalogue }), nom, entree);
    }
    const { projet: voulu, ...reste } = entree;
    if (!siens.length) return refuser(`aucun projet ouvert à cet agent : la personne les choisit sur ${config.adresse}/agents`);
    if (voulu === undefined && siens.length > 1) return refuser(`plusieurs projets sont ouverts : dites lequel par « projet » (${siens.map((p) => p.id).join(', ')})`);
    const p = voulu === undefined ? siens[0] : siens.find((x) => x.id === voulu);
    if (!p) return refuser(`projet inconnu ou fermé à cet agent : ${siens.map((x) => x.id).join(', ')}`);
    const propose = QUI_PROPOSENT.includes(nom);
    if (propose && !p.ecrire) return refuser(p.archive ? 'ce projet est archivé : il se lit, mais ne change plus' : 'la personne a un droit de lecture sur ce projet : cet agent ne peut rien y proposer');
    // Le nom de l'agent suit celui de la personne partout où le studio dit qui a fait quoi.
    const acteur = { id: personne.id, nom: `${personne.nom} (avec ${acces.nom})` };
    let r;
    try { r = await executer(p.id, personne, propose, { outil: nom, entree: reste, ecrire: p.ecrire, office: propose && acces.office ? {} : null, acteur }); } catch (e) {
      if (!(e instanceof Refus)) throw e;
      return refuser(e.message);
    }
    const note = { par: personne, projet: p.id, agent: acces.nom };
    if (nom === 'proposer' && !r.erreur) {
      registre.journaliser(r.appliquee ? 'agent-application' : 'agent-proposition', { ...note, proposition: r.proposition });
      const lien = `${config.adresse}/p/${p.id}/#/propositions/${r.proposition}`;
      return { texte: JSON.stringify({ lien, aFaire: r.appliquee ? 'Appliquée au brouillon, pas publiée. Dites à la personne ce qui a changé, avec ce lien : elle peut l\'annuler dans le studio.' : 'Donnez ce lien à la personne : rien ne change dans le projet tant qu\'elle n\'a pas accepté dans le studio.', ...JSON.parse(r.texte) }), erreur: false };
    }
    if (nom === 'refuser' && !r.erreur) registre.journaliser('agent-retrait', { ...note, proposition: String(reste.id) });
    if (nom === 'annuler' && !r.erreur) registre.journaliser('agent-annulation', { ...note, proposition: String(reste.id) });
    const jour = `${acces.id} ${p.id} ${new Date().toISOString().slice(0, 10)}`;
    if (!propose && !lus.has(jour)) {
      if (lus.size > 5000) lus.clear();
      lus.add(jour);
      registre.journaliser('agent-lecture', note);
    }
    return { texte: r.texte, erreur: r.erreur };
  }

  /** Trop d'appels dans la minute : secondes à attendre, ou 0. */
  function attente(id) {
    const maintenant = Date.now();
    let c = compteurs.get(id);
    if (!c || maintenant - c.depuis >= MINUTE) {
      for (const [k, x] of compteurs) if (maintenant - x.depuis >= MINUTE) compteurs.delete(k);
      compteurs.set(id, c = { depuis: maintenant, appels: 0 });
    }
    c.appels += 1;
    return c.appels > appelsMax ? Math.ceil((c.depuis + MINUTE - maintenant) / 1000) : 0;
  }

  /**
   * Adresse MCP. Ni cookie ni session du studio n'y sont lus : seul le jeton de l'en-tête compte. L'origine n'y ajoute
   * donc rien, et aucune page d'un autre site ne peut en lire la réponse (aucun en-tête CORS).
   */
  async function servirMcp(req, res) {
    if (!admis()) throw new Refus(403, 'les agents extérieurs ne sont pas admis dans ce studio', 'agents-coupes');
    const jeton = /^Bearer +(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const acces = jeton ? agents.reconnaitre(jeton) : null;
    const personne = acces && registre.personne(acces.personne);
    if (!personne) return json(res, 401, { erreur: 'cet agent doit se connecter', code: 'agent-non-connecte' }, { 'www-authenticate': oauth.defi(jeton ? 'invalid_token' : null) });
    if (req.method !== 'POST') return json(res, 405, { erreur: 'méthode non permise' }, { allow: 'POST' });
    const attendre = attente(acces.id);
    if (attendre) return json(res, 429, { erreur: 'trop d\'appels en peu de temps' }, { 'retry-after': String(attendre) });
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new Refus(415, 'corps JSON attendu');
    const texte = (await lireOctets(req, MO, 'message trop volumineux (1 Mo au plus)')).toString('utf8');
    agents.noterUsage(acces.id);
    const r = await repondre(texte, req.headers, {
      serveur: { name: 'studio-defar', title: 'Studio defar', version }, instructions: INSTRUCTIONS_AGENT,
      outils: { lister: () => descriptionsPourAgent({ ecrire: acces.ecrire, office: acces.office }), appeler: (nom, entree) => appeler(acces, personne, nom, entree) },
    });
    if (r.corps) return json(res, r.status, r.corps);
    res.writeHead(r.status, { 'cache-control': 'no-store' });
    return res.end();
  }

  // ---- OAuth : jetons
  const lireChamps = async (req) => {
    if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers['content-type'] ?? '')) throw new Refus(415, 'formulaire attendu');
    return new URLSearchParams((await lireOctets(req)).toString('utf8'));
  };
  function echanger(f) {
    const non = (error, error_description) => ({ status: 400, corps: { error, error_description } });
    if (!admis()) return non('invalid_grant', 'les agents extérieurs ne sont plus admis dans ce studio');
    if (!oauth.ressourceBonne(f.get('resource'))) return non('invalid_target', `ressource attendue : ${oauth.ressource}`);
    if (f.get('grant_type') === 'refresh_token') {
      const jetons = agents.renouveler(f.get('refresh_token') ?? '', f.get('client_id'));
      return jetons ? { status: 200, corps: { ...jetons, scope: PORTEE } } : non('invalid_grant', 'connexion terminée : la personne doit reconnecter l\'agent');
    }
    if (f.get('grant_type') !== 'authorization_code') return non('unsupported_grant_type', 'authorization_code ou refresh_token');
    const code = codes.lire(f.get('code'));
    // Présenté deux fois, un code a pu être volé : ce qu'il a ouvert se referme.
    if (code?.servi) { agents.retirer(code.servi); return non('invalid_grant', 'code déjà utilisé'); }
    if (!code || code.client !== f.get('client_id') || code.retour !== (f.get('redirect_uri') ?? code.retour) || !oauth.preuve(f.get('code_verifier'), code.defi) || !registre.personne(code.personne)) return non('invalid_grant', 'code inconnu, expiré ou demandé par un autre');
    const { id, ...jetons } = agents.connecter(code);
    code.servi = id;
    registre.journaliser('agent-connecte', { par: registre.personne(code.personne), agent: code.nom });
    return { status: 200, corps: { ...jetons, scope: PORTEE } };
  }

  /** Routes sans session du studio : descriptions, jetons, adresse MCP. Rend false si ce n'en est pas une. */
  async function servirPublic(req, res, url) {
    const chemin = url.pathname;
    if (chemin === '/mcp') { await servirMcp(req, res); return true; }
    if (chemin.startsWith('/.well-known/')) {
      const d = (req.method === 'GET' || req.method === 'HEAD') && admis() ? oauth.description(chemin) : null;
      json(res, d ? 200 : 404, d ?? { erreur: 'introuvable' });
      return true;
    }
    if (!['/oauth/enregistrer', '/oauth/jeton', '/oauth/revoquer'].includes(chemin)) return false;
    if (req.method !== 'POST') { json(res, 405, { error: 'invalid_request' }, { allow: 'POST' }); return true; }
    if (chemin === '/oauth/enregistrer') {
      let d = null;
      try { d = JSON.parse((await lireOctets(req)).toString('utf8')); } catch (e) { if (e instanceof Refus) throw e; }
      const r = admis() ? oauth.enregistrer(d) : { status: 403, corps: { error: 'access_denied', error_description: 'les agents extérieurs ne sont pas admis dans ce studio' } };
      json(res, r.status, r.corps);
    } else if (chemin === '/oauth/jeton') {
      const r = echanger(await lireChamps(req));
      json(res, r.status, r.corps);
    } else {
      const a = agents.revoquer((await lireChamps(req)).get('token') ?? '');
      if (a) registre.journaliser('agent-retire', { par: registre.personne(a.personne), agent: a.nom, personne: a.personne });
      json(res, 200, {});
    }
    return true;
  }

  // ---- Pages de la personne connectée
  const compte = (personne) => ({ personne, motDePasse: aUnMotDePasse(personne) });
  /** Projets cochés dans un formulaire, parmi ceux que la personne peut ouvrir à un agent. */
  const suivants = (f) => f.get('suivants') === '1';
  /** Droit choisi : lire, proposer, ou proposer et appliquer d'office. */
  const droits = (f) => ({ ecrire: ['proposer', 'appliquer'].includes(f.get('droit')), office: f.get('droit') === 'appliquer' });
  const choisis = (f, personne) => { const possibles = projetsPossibles(personne.id).filter((p) => p.permis).map((p) => p.id); return f.getAll('projet').filter((p, i, t) => possibles.includes(p) && t.indexOf(p) === i); };

  /** Page où la personne accepte ou refuse un agent, puis retour chez lui. */
  async function servirAutorisation(req, res, url, personne) {
    if (!admis()) throw new Refus(403, 'les agents extérieurs ne sont pas admis dans ce studio : demandez à l\'administrateur', 'agents-coupes');
    const f = req.method === 'POST' ? await lireFormulaire(req) : null;
    const q = f ? new URLSearchParams(f.get('demande') ?? '') : url.searchParams;
    const d = await oauth.lireDemande(q);
    // La politique de ces pages interdit à un formulaire de mener ailleurs : une page fait le retour.
    const revenir = (reponse, accepte) => html(res, 200, pageRetour({ nom: d.client.nom, adresse: oauth.revenir(d, reponse), accepte }));
    if (d.erreur) return revenir({ error: d.erreur }, false);
    const montrer = (status, reste = {}) => html(res, status, pageAutoriser({ ...compte(personne), nom: d.client.nom, hote: d.hote, demande: q.toString(), projets: projetsPossibles(personne.id), ecrire: true, ...reste }));
    if (!f) return montrer(200);
    if (f.get('geste') !== 'autoriser') return revenir({ error: 'access_denied' }, false);
    const projets = choisis(f, personne);
    const reste = { projetsChoisis: projets, suivants: suivants(f), ...droits(f) };
    if (!projets.length && !reste.suivants) return montrer(400, { ...reste, erreur: 'Choisissez au moins un projet.' });
    if (agents.lister(personne.id).length >= ACCES_MAX) return montrer(409, { ...reste, erreur: `Vous avez déjà ${ACCES_MAX} agents connectés, le maximum. Retirez-en un depuis « Agents connectés ».` });
    return revenir({ code: codes.creer({ personne: personne.id, client: d.client.id, nom: d.client.nom, hote: d.hote, retour: d.retour, defi: d.defi, projets, suivants: reste.suivants, ...droits(f) }) }, true);
  }

  const FAITS = { retire: 'L\'agent est retiré. Il n\'a plus accès à rien.', change: 'Les accès de l\'agent sont changés.' };
  async function servirPage(req, res, url, personne) {
    const vue = (status, reste = {}) => html(res, status, pageAgents({ ...compte(personne), admis: admis(), adresse: oauth.ressource, acces: agents.lister(personne.id), projets: projetsPossibles(personne.id), ...reste }));
    const sien = (id) => { const a = agents.acces(id); return a?.personne === personne.id ? a : null; };
    if (req.method === 'GET') {
      const q = url.searchParams;
      return vue(200, { message: Object.hasOwn(FAITS, q.get('fait') ?? '') ? FAITS[q.get('fait')] : null, modifier: sien(q.get('modifier')), retirer: sien(q.get('retirer')) });
    }
    const f = await lireFormulaire(req);
    const geste = f.get('geste');
    if (geste === 'cle') {
      if (!admis()) throw new Refus(403, 'les agents extérieurs ne sont pas admis dans ce studio', 'agents-coupes');
      const saisie = { nom: nomDAgent(f.get('nom')), projets: choisis(f, personne), suivants: suivants(f), ...droits(f) };
      const erreur = !saisie.nom ? 'Donnez un nom à cet agent.' : !saisie.projets.length && !saisie.suivants ? 'Choisissez au moins un projet.' : null;
      if (erreur) return vue(400, { saisie: { ...saisie, erreur } });
      let c;
      try { c = agents.creerCle({ personne: personne.id, ...saisie }); } catch (e) {
        if (!(e instanceof Refus)) throw e;
        return vue(e.status, { saisie: { ...saisie, erreur: phrase(e.message) } });
      }
      registre.journaliser('agent-cle', { par: personne, agent: saisie.nom });
      return vue(200, { cle: { nom: saisie.nom, cle: c.cle, jusqua: c.jusqua, jours: DUREE_CLE / (24 * 60 * MINUTE) } });
    }
    const a = sien(f.get('acces'));
    if (!a) throw new Refus(404, 'cet agent n\'est plus connecté', 'agent-absent');
    if (geste === 'retirer') {
      agents.retirer(a.id);
      registre.journaliser('agent-retire', { par: personne, agent: a.nom, personne: personne.id });
      return renvoyer(res, '/agents?fait=retire', {}, 303);
    }
    if (geste === 'modifier') {
      const projets = choisis(f, personne);
      if (!projets.length && !suivants(f)) return vue(400, { modifier: { ...a, projets, suivants: false, ...droits(f), erreur: 'Choisissez au moins un projet, ou retirez l\'agent.' } });
      agents.modifier(a.id, { projets, suivants: suivants(f), ...droits(f) });
      registre.journaliser('agent-modifie', { par: personne, agent: a.nom });
      return renvoyer(res, '/agents?fait=change', {}, 303);
    }
    throw new Refus(400, 'geste inconnu');
  }

  return {
    servirPublic, servirAutorisation, servirPage, admis,
    /** Pour l'administrateur : les agents de tous, sans leurs projets. */
    lister: () => agents.lister().map((a) => ({ ...a, qui: registre.personne(a.personne)?.nom ?? '' })),
    retirer(id, par) {
      const a = agents.retirer(id);
      if (a) registre.journaliser('agent-retire', { par, agent: a.nom, personne: a.personne });
      return a;
    },
    /** Un agent de cette personne sur ce projet, pour « Demander à mon agent » : « connecte », « possible » (à connecter), ou null. */
    pour(personne, projet) {
      if (!admis() || !['concepteur', 'responsable'].includes(permis(projet, personne))) return null;
      return agents.lister(personne).some((a) => a.ecrire && a.projets.includes(projet)) ? 'connecte' : 'possible';
    },
    ouvrirLeNouveau: agents.ouvrirLeNouveau.bind(agents),
    retirerTout: agents.retirerTout.bind(agents),
  };
}
