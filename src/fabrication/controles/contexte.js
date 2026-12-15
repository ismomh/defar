// Contexte commun des familles de contrôles dérivés (docs/fabrication.md, rang 4) : construction du
// contexte que jouerControles (../controles.js) passe à chaque famille, et aides partagées par
// plusieurs familles, toutes déduites du seul modèle résolu.
//
// Partage : le contexte porte ce qui dépend du transport et de l'essai en cours (appel, reference,
// noter, reinitialiser, reinitialiserReference, lister, personas, entites) ; les aides pures (dire,
// cheminDe, droitsSur, premierEcart…) s'importent de ce module.

import { organigrammeDuJeu, rolesEffectifs } from './rattachements.js';

const NIVEAUX = { none: 0, read: 1, write: 2 };
export const cheminDe = (ref) => `/api/data/${ref.replace(':', '/')}`;
const joindre = (v) => (v === undefined || v === null ? undefined : [].concat(v).join(','));
export const taille = 200;

/** Rôles de module d'un persona, par ses rôles applicatifs (y compris ceux réservés à une structure, for). */
export function rolesDeModule(modele, persona) {
  const roles = new Set();
  for (const r of persona.roles ?? []) for (const inclus of modele.roles[r]?.includes ?? []) roles.add(inclus);
  return [...roles];
}

/** Droits des rôles d'un persona sur une entité (ceux dont l'accès n'est pas « none »). */
export function droitsSur(modele, roles, ref) {
  return roles.map((r) => modele.moduleRoles[r]?.entities?.[ref]).filter((d) => d && d.access !== 'none');
}

/** Niveau le plus élevé qu'un persona peut avoir sur un membre, tous enregistrements confondus. */
export function niveauMaximal(droits, membre) {
  let n = 0;
  for (const d of droits) n = Math.max(n, NIVEAUX[d.attributes?.[membre] ?? d.access]);
  return ['none', 'read', 'write'][n];
}

/** Vrai si l'entité est la cible d'une composition d'une entité que les rôles voient (de proche en proche). */
export function atteinteParComposition(modele, roles, ref, vues = new Set()) {
  for (const [parent, e] of Object.entries(modele.entities)) {
    if (vues.has(parent)) continue;
    for (const m of Object.values(e.members)) {
      if (m.kind !== 'relation' || !m.composition || m.target !== ref) continue;
      if (droitsSur(modele, roles, parent).length) return true;
      vues.add(parent);
      if (atteinteParComposition(modele, roles, parent, vues)) return true;
    }
  }
  return false;
}

/**
 * Parcours commun d'un contenu d'écran (format wf : un nœud est un objet à une clé, son corps porte content et
 * slots), en profondeur et dans l'ordre : [{ cle, nom, corps }] des nœuds que retient retenu(nom, corps), où cle
 * est la clé du nœud et nom cette clé sans le préfixe « wf- ». Un nœud qu'elaguer(nom, corps) écarte n'est ni
 * retenu ni visité, ses descendants non plus. Toutes les familles qui cherchent des composants d'écran passent
 * par lui (docs/fabrication.md, « Ajouter une famille »).
 */
export function parcourirEcran(contenu, { retenu = () => true, elaguer = () => false } = {}) {
  const trouves = [];
  const visiter = (n) => {
    if (Array.isArray(n)) { n.forEach(visiter); return; }
    if (n === null || typeof n !== 'object') return;
    const [cle] = Object.keys(n);
    const corps = n[cle];
    if (Array.isArray(corps)) { visiter(corps); return; }
    if (corps === null || typeof corps !== 'object') return;
    const nom = cle.replace(/^wf-/, '');
    if (elaguer(nom, corps)) return;
    if (retenu(nom, corps)) trouves.push({ cle, nom, corps });
    visiter(corps.content);
    for (const c of Object.values(corps.slots ?? {})) visiter(c);
  };
  visiter(contenu);
  return trouves;
}

/** Composants agrégés (measure) d'un contenu d'écran, dans l'ordre : [{ nom, corps }] (nom : la clé du nœud). */
export const composantsAgreges = (contenu) => parcourirEcran(contenu, { retenu: (_, corps) => corps.measure !== undefined }).map(({ cle, corps }) => ({ nom: cle, corps }));

/** Composants d'un contenu d'écran retenus par un prédicat sur leur nom (sans « wf- »), dans l'ordre : [{ nom, corps }]. */
export const composantsNommes = (contenu, retenu) => parcourirEcran(contenu, { retenu: (nom) => retenu(nom) }).map(({ nom, corps }) => ({ nom, corps }));

/** Requête GET …/aggregate d'un composant servi. */
export const requeteAgregat = (corps) => ({
  group: joindre(corps.group), measure: joindre(corps.measure), sort: joindre(corps.sort), limit: corps.limit,
  filter: corps.filter ? JSON.stringify({ rule: corps.filter }) : undefined,
});

// Un identifiant technique, éventuellement suivi d'un rang (tâche « <uuid>.0 »).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.\d+)?$/i;
/** Une réponse sans ses identifiants techniques, clés triées : deux applications n'attribuent pas les mêmes. */
export function sansIdentifiants(valeur) {
  if (Array.isArray(valeur)) return valeur.map(sansIdentifiants);
  if (valeur === null || typeof valeur !== 'object') return valeur;
  const copie = {};
  for (const cle of Object.keys(valeur).sort()) {
    if (cle === 'id' && typeof valeur[cle] === 'string' && UUID.test(valeur[cle])) continue;
    copie[cle] = sansIdentifiants(valeur[cle]);
  }
  return copie;
}

/** Premier écart entre ce qui est attendu et ce qui est reçu (« chemin : attendu …, reçu … »), ou null. */
export function premierEcart(attendu, recu, chemin = '') {
  const ici = chemin || 'réponse';
  const court = (v) => { const t = JSON.stringify(v) ?? 'rien'; return t.length > 80 ? `${t.slice(0, 77)}…` : t; };
  if (Array.isArray(attendu) && Array.isArray(recu)) {
    if (attendu.length !== recu.length) return `${ici} : ${attendu.length} élément(s) attendu(s), ${recu.length} reçu(s)`;
    for (let i = 0; i < attendu.length; i += 1) {
      const e = premierEcart(attendu[i], recu[i], `${chemin}[${i}]`);
      if (e) return e;
    }
    return null;
  }
  if (attendu && recu && typeof attendu === 'object' && typeof recu === 'object' && !Array.isArray(attendu) && !Array.isArray(recu)) {
    for (const cle of [...new Set([...Object.keys(attendu), ...Object.keys(recu)])].sort()) {
      const suite = chemin ? `${chemin}.${cle}` : cle;
      if (!Object.hasOwn(recu, cle)) return `${suite} : attendu ${court(attendu[cle])}, absent`;
      if (!Object.hasOwn(attendu, cle)) return `${suite} : inattendu (${court(recu[cle])})`;
      const e = premierEcart(attendu[cle], recu[cle], suite);
      if (e) return e;
    }
    return null;
  }
  return Object.is(attendu, recu) ? null : `${ici} : attendu ${court(attendu)}, reçu ${court(recu)}`;
}

/** Un transport qui ne lève pas : une application injoignable répond { status: 0 }. */
const vers = (t) => async (methode, chemin, options) => {
  try {
    return await t(methode, chemin, options);
  } catch (e) {
    return { status: 0, corps: { code: 'injoignable', detail: e.message } };
  }
};

/** Une réponse en clair : « statut code — détail ». */
export const dire = (r) => `${r.status}${r.corps?.code ? ` ${r.corps.code}` : ''}${r.corps?.detail ? ` — ${r.corps.detail}` : ''}`;

/**
 * Contexte commun des familles : { modele, essai, ressources, personas, entites, organigramme, controles, noter, appel,
 * reference, reinitialiser, reinitialiserReference, lister }.
 *  - ressources : Map empreinte → { octets } des ressources du modèle résolu (resoudreProjet), d'où la famille
 *    « reprise » prend les fichiers d'import d'essai qu'elle envoie ; null si la chaîne ne les fournit pas ;
 *  - personas : [{ id, label, login, roles, inclus, module }], inclus les rôles de module de ses rôles
 *    applicatifs, module ceux qui valent pour lui au départ du jeu d'essai (for, rattachements.js) ;
 *  - organigramme : celui du jeu d'essai (rattachements.js), null sans organisation dans le modèle ;
 *  - noter(famille, description, ok, detail) consigne un contrôle dans controles et rend ok ; jouerControles
 *    ne passe aux familles ni controles (réservé au bilan) ni cette forme : chacune reçoit un noter(description,
 *    ok, detail) déjà lié au nom de sa ligne du registre ;
 *  - appel est le transport de l'application, reference celui de l'exécution de référence (null sans oracle),
 *    tous deux enveloppés par vers : ils ne lèvent pas, une application injoignable répond { status: 0 } ;
 *  - reinitialiser({ services, settings }) réinitialise le jeu d'essai de l'application, avec des simulations de
 *    services propres au contrôle (docs/scenarios.md) ou des valeurs de paramètres applicatifs (famille
 *    « parametres-applicatifs ») ; reinitialiserReference({ settings }) celui de l'exécution de référence. Une
 *    clé absente n'est pas envoyée. Une famille qui a besoin d'un autre état initial étend reinitialiser ici,
 *    par une clé nommée de plus ;
 *  - lister(persona, entité[, transport]) rend tous les enregistrements que voit le persona (null s'il n'y a pas
 *    accès), chez l'application par défaut, ou par le transport donné (reference).
 */
export function creerContexte({ modele, essai, transport, oracle = null, ressources = null }) {
  const controles = [];
  // Rôles de module d'un persona : inclus, ceux de ses rôles applicatifs ; module, ceux qui valent pour lui au
  // départ du jeu d'essai (un rôle réservé à une structure, for, ne vaut que pour une personne qui y est
  // rattachée, docs/conception-cloisonnement.md, décision 8), calculés sur les données du jeu d'essai.
  const organigramme = organigrammeDuJeu(modele, essai);
  const personas = Object.entries(essai.personas ?? {}).map(([id, p]) => {
    const inclus = rolesDeModule(modele, p);
    return { id, ...p, roles: p.roles ?? [], inclus, module: rolesEffectifs(modele, organigramme, inclus, p.login ?? id) };
  });
  const entites = Object.keys(modele.entities);

  const noter = (famille, description, ok, detail = null) => {
    controles.push({ famille, description, ok: Boolean(ok), ...(ok || detail === null ? {} : { detail }) });
    return Boolean(ok);
  };
  const appel = vers(transport);
  const reference = oracle ? vers(oracle) : null;
  // Corps de la réinitialisation : chaque clé nommée n'est envoyée que si elle est donnée (docs/fabrication.md,
  // « Ajouter une famille ») ; services : simulations propres au contrôle ; settings : valeurs des paramètres
  // applicatifs ({ "module:nom": valeur }, famille « parametres-applicatifs ») ; given : lignes chargées en plus du jeu
  // d'essai, comme le given d'un scénario ([{ entity, rows }], famille « numerotation ») ; importClosed : fenêtre de reprise
  // fermée par l'exploitant (famille « reprise »).
  const corpsDeReinitialisation = ({ services = null, settings = null, given = null, importClosed = false } = {}) => ({ ...(services ? { services } : {}), ...(settings ? { settings } : {}), ...(given ? { given } : {}), ...(importClosed ? { importClosed: true } : {}) });
  const reinitialiser = async (options = {}) => {
    const r = await appel('POST', '/api/essai/reinitialiser', { corps: corpsDeReinitialisation(options) });
    if (r.status >= 400 || r.status === 0) throw new Error(`réinitialisation du jeu d'essai impossible : ${dire(r)}`);
  };
  const reinitialiserReference = async ({ settings = null } = {}) => {
    const r = await reference('POST', '/api/essai/reinitialiser', { corps: corpsDeReinitialisation({ settings }) });
    if (r.status >= 400 || r.status === 0) throw new Error(`réinitialisation de l'exécution de référence impossible : ${dire(r)}`);
  };
  const lister = async (persona, ref, par = appel) => {
    const items = [];
    for (let page = 1; page <= 25; page += 1) {
      const r = await par('GET', cheminDe(ref), { persona: persona.id, requete: { page, size: taille } });
      if (r.status !== 200) return null;
      items.push(...(r.corps.items ?? []));
      if (items.length >= (r.corps.total ?? 0) || !(r.corps.items ?? []).length) break;
    }
    return items;
  };

  return { modele, essai, ressources, personas, entites, organigramme, controles, noter, appel, reference, reinitialiser, reinitialiserReference, lister };
}
