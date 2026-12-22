// Famille « portee » des contrôles dérivés (docs/conception-cloisonnement.md, décision 12 et section 10 ;
// docs/fabrication.md, « Contrôles dérivés du modèle ») : rôles réservés à une structure (for).
//
// Les attendus se calculent sur les données du jeu d'essai (organigramme, rattachement de chaque persona :
// rattachements.js) et la fermeture des vecteurs (src/portee.js), jamais en interrogeant un moteur. Un rôle
// réservé ne vaut que pour une personne rattachée à sa structure (ou en dessous, avec includeDescendants), et
// cela partout : rôles de la session, fonctionnalités, rôles des écrans, hasRole, API déclarées, transitions,
// désignation des approbateurs, droit d'écriture des paramètres ; l'organisation ne s'écrit que par un rôle
// transverse, personne ne modifie son propre rattachement, une boucle est refusée ; un changement de
// rattachement vaut dès la requête suivante. Chaque contrôle a son mutant (tests/fabrication-portee.test.js).
//
// Les entités cloisonnées et la portée des rôles (dataScope, scope : décisions 2, 6 et 9) se contrôlent dans
// portee-donnees.js ; les désignations par un rôle à portée (9c) ici, avec celles des rôles réservés (section 3).
// La famille ne joue rien pour un modèle sans rôle réservé ni entité cloisonnée.
import { cheminDe, dire, parcourirEcran } from './contexte.js';
import {
  roleVaut, roleDesigne, structuresDuRole, cheminDeCloisonnement, lignesDuJeu, structureDeLaLigne, porteeDuRole, couvre, signatureDeLigne, signatureServie,
} from './rattachements.js';
import { controlerPorteeDesDonnees } from './portee-donnees.js';

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const trie = (l) => [...l].sort();
const court = (l) => JSON.stringify(trie(l));
const NIVEAUX = { none: 0, read: 1, write: 2 };
const valeurDe = (v) => (v === undefined || v === null ? null : estObjet(v) ? v.id ?? null : v);

/** Nœuds d'un contenu d'écran qui portent roles, en profondeur ; ceux d'un nœud retiré ne comptent pas si garder le dit. */
function noeudsARoles(contenu, garder = () => true) {
  return parcourirEcran(contenu, {
    retenu: (_, corps) => Array.isArray(corps.roles),
    elaguer: (_, corps) => Array.isArray(corps.roles) && !garder(corps.roles),
  }).map(({ cle, corps }) => `${cle}[${trie(corps.roles).join(',')}]`);
}

/** Règles citées par when dans un contenu d'écran. */
const reglesDAffichage = (contenu) => new Set(parcourirEcran(contenu, { retenu: (_, corps) => typeof corps.when === 'string' }).map(({ corps }) => corps.when));

/**
 * Valeur d'une expression faite seulement de hasRole, and, or, ! et de littéraux booléens, pour des rôles donnés ;
 * undefined si l'expression lit autre chose (elle n'est alors pas contrôlée ici).
 */
function valeurDeRoles(expr, roles) {
  if (typeof expr === 'boolean') return expr;
  if (!estObjet(expr) || Object.keys(expr).length !== 1) return undefined;
  const [op, arg] = Object.entries(expr)[0];
  const args = Array.isArray(arg) ? arg : [arg];
  if (op === 'hasRole') return typeof args[0] === 'string' && args.length === 1 ? roles.includes(args[0]) : undefined;
  const valeurs = args.map((a) => valeurDeRoles(a, roles));
  if (valeurs.some((v) => v === undefined)) return undefined;
  if (op === 'and') return valeurs.every(Boolean);
  if (op === 'or') return valeurs.some(Boolean);
  if (op === '!' && valeurs.length === 1) return !valeurs[0];
  return undefined;
}

/** L'expression cite-t-elle hasRole sur l'un de ces rôles ? */
function citeUnRole(expr, roles) {
  if (Array.isArray(expr)) return expr.some((x) => citeUnRole(x, roles));
  if (!estObjet(expr)) return false;
  return Object.entries(expr).some(([op, arg]) => (op === 'hasRole' && [].concat(arg).some((r) => roles.has(r))) || citeUnRole(arg, roles));
}

/** Le rôle écrit-il ce membre d'une entité (droit write et update, ou create) ? */
function ecritLeMembre(droits, membre, { creation = false } = {}) {
  if (!droits || droits.access === 'none') return false;
  if (!(creation ? droits.create : droits.update)) return false;
  return NIVEAUX[droits.attributes?.[membre] ?? droits.access] === NIVEAUX.write;
}

export async function controlerPortee(contexte) {
  await controlerRolesReserves(contexte);
  await controlerPorteeDesDonnees(contexte);
}

async function controlerRolesReserves({ modele, essai, personas, organigramme, appel, noter, reinitialiser, lister }) {
  const reserves = new Set(Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => r.for).map(([ref]) => ref));
  const cloisonnees = Object.keys(modele.entities).filter((ref) => cheminDeCloisonnement(modele, ref));
  if ((!reserves.size && !cloisonnees.length) || !modele.organization || !organigramme) return;
  const o = modele.organization;
  const fonctionnalitesDe = (roles) => new Set(roles.flatMap((r) => modele.moduleRoles[r]?.features ?? []).filter((f) => modele.features[f]));
  const reservesDe = (persona) => persona.inclus.filter((r) => reserves.has(r));
  const concernes = personas.filter((p) => reservesDe(p).length);
  const loginDe = (persona) => persona.login ?? persona.id;

  const transverses = (persona) => persona.module.filter((r) => !modele.moduleRoles[r]?.for);
  const cleS = modele.entities[o.entity].key;
  const login = modele.app.auth?.user?.login;

  await reinitialiser();

  // 1. et 2. (rôles réservés seulement) — 1. Rôles de la session, fonctionnalités, rôles des écrans, hasRole, API déclarées, paramètres : pour chaque
  // persona, exactement ce que donnent ses rôles qui valent.
  const ecransARoles = Object.entries(modele.screens).filter(([, s]) => noeudsARoles(s.content, (roles) => roles.some((r) => reserves.has(r))).length);
  const reglesARoles = Object.fromEntries(Object.entries(modele.rules).filter(([, r]) => r.kind === 'expr' && citeUnRole(r.expr, reserves))
    .map(([ref, r]) => [ref, r.expr]));
  const ecransAConditions = Object.entries(modele.screens).filter(([, s]) => [...reglesDAffichage(s.content)].some((r) => reglesARoles[r] !== undefined));
  const fonctionnalitesReservees = fonctionnalitesDe([...reserves]);
  const apis = Object.entries(modele.features).filter(([f]) => fonctionnalitesReservees.has(f))
    .flatMap(([f, feature]) => (feature.api ?? []).filter((a) => a.operation === 'list' && (a.visibility ?? 'internal') === 'internal').map((a) => ({ feature: f, api: a })));
  const parametresReserves = Object.keys(modele.settings ?? {}).filter((id) => [...reserves].some((r) => modele.moduleRoles[r]?.settings?.[id] === 'write'));

  for (const persona of reserves.size ? personas : []) {
    const roles = persona.module;
    const session = await appel('GET', '/api/meta/session', { persona: persona.id });
    noter(`${persona.id} : les rôles de module de la session sont ceux qui valent pour lui (${court(roles)})`,
      session.status === 200 && court(session.corps?.moduleRoles ?? []) === court(roles),
      session.status === 200 ? `reçus : ${court(session.corps?.moduleRoles ?? [])}` : `réponse : ${dire(session)}`);
    const meta = await appel('GET', '/api/meta/app', { persona: persona.id });
    const attendues = fonctionnalitesDe(roles);
    noter(`${persona.id} : /api/meta/app ouvre les fonctionnalités de ses rôles qui valent (${court(attendues)})`,
      meta.status === 200 && court(Object.keys(meta.corps?.features ?? {})) === court(attendues),
      meta.status === 200 ? `reçues : ${court(Object.keys(meta.corps?.features ?? {}))}` : `réponse : ${dire(meta)}`);
    for (const [ref, ecran] of ecransARoles) {
      if (!attendues.has(ecran.feature) || meta.status !== 200) continue;
      const attendu = noeudsARoles(ecran.content, (rs) => rs.some((r) => roles.includes(r)));
      const servi = meta.corps?.screens?.[ref];
      const recu = servi ? noeudsARoles(servi.content) : null;
      noter(`${persona.id} : l'écran ${ref} ne garde que les composants réservés à ses rôles qui valent`,
        recu !== null && JSON.stringify(recu) === JSON.stringify(attendu), recu ? `attendus : ${attendu.join(' ')} ; reçus : ${recu.join(' ')}` : 'écran non servi');
    }
    for (const [ref, ecran] of ecransAConditions) {
      const r = await appel('POST', `/api/screens/${ref.replace(':', '/')}/conditions`, { persona: persona.id, corps: {} });
      if (!attendues.has(ecran.feature)) {
        noter(`${persona.id} : les conditions d'affichage de ${ref} lui sont refusées (403, écran hors de ses fonctionnalités)`, r.status === 403, `réponse : ${dire(r)}`);
        continue;
      }
      for (const regle of reglesDAffichage(ecran.content)) {
        const attendu = valeurDeRoles(reglesARoles[regle], roles);
        if (attendu === undefined) continue;
        noter(`${persona.id} : la condition ${regle} (hasRole) de ${ref} vaut ${attendu}`, r.status === 200 && r.corps?.conditions?.[regle] === attendu,
          r.status === 200 ? `reçu : ${JSON.stringify(r.corps?.conditions?.[regle])}` : `réponse : ${dire(r)}`);
      }
    }
    for (const { feature, api } of apis) {
      const r = await appel('GET', `/api/services/${api.id.replace(':', '/')}`, { persona: persona.id });
      const ouverte = attendues.has(feature);
      noter(`${persona.id} : l'API déclarée ${api.id} lui est ${ouverte ? 'servie (200)' : 'refusée (403)'}`, r.status === (ouverte ? 200 : 403), `réponse : ${dire(r)}`);
    }
    if (parametresReserves.length) {
      const r = await appel('GET', '/api/settings', { persona: persona.id });
      for (const id of parametresReserves) {
        const attendu = roles.some((role) => modele.moduleRoles[role]?.settings?.[id] === 'write');
        const item = r.status === 200 ? (r.corps?.items ?? []).find((x) => x.id === id) : null;
        noter(`${persona.id} : le paramètre ${id} lui est ${attendu ? 'modifiable' : 'en lecture seule'} (droit d'écriture d'un rôle qui vaut)`,
          item !== null && item !== undefined && item.editable === attendu, item ? `editable : ${item.editable}` : `réponse : ${dire(r)}`);
      }
    }
  }

  // 2. Transitions réservées à un rôle réservé : annoncées et accordées selon les rôles qui valent, sur un
  // enregistrement que le persona voit dans l'état de départ (sans garde when ni circuit d'approbation).
  for (const w of modele.workflows) {
    for (const t of w.transitions.filter((x) => x.roles?.some((r) => reserves.has(r)) && !x.when && !x.approval && !x.system)) {
      for (const persona of concernes.filter((p) => t.roles.some((r) => p.inclus.includes(r)))) {
        const vaut = t.roles.some((r) => persona.module.includes(r));
        const items = await lister(persona, w.entity);
        const x = (items ?? []).find((e) => t.from.includes(e[w.stateField]));
        if (!x) continue;
        const annoncee = (x._allowed?.transitions ?? []).includes(t.id);
        noter(`${persona.id} : la transition ${t.id} de ${w.entity} lui est ${vaut ? 'annoncée' : 'retirée'} (rôle ${t.roles.join(', ')} ${vaut ? 'qui vaut' : 'réservé à une autre structure'})`,
          annoncee === vaut, `_allowed.transitions : ${JSON.stringify(x._allowed?.transitions ?? [])}`);
        if (!vaut) {
          const r = await appel('POST', `${cheminDe(w.entity)}/${x.id}/transitions/${t.id}`, { persona: persona.id, corps: {} });
          noter(`${persona.id} : la transition ${t.id} lui est refusée (403)`, r.status === 403, `réponse : ${dire(r)}`);
          if (r.status < 400) await reinitialiser();
        }
      }
    }
  }

  // 3. Désignations par un rôle réservé (approbateurs d'une étape, directement ou par la règle roleMembers ;
  // escalade ; notify d'une transition) : les porteurs du rôle pour qui il vaut (l'auteur de la transition écarté
  // des approbateurs, sauf allowSelfApproval), lus par POST /api/essai/observer et le journal des notifications
  // d'essai, après une transition jouée sur un enregistrement du jeu d'essai.
  // Désignation par un rôle à portée sur une entité cloisonnée (9c) : seulement les porteurs dont la portée couvre
  // l'enregistrement de référence, dont la structure se lit sur sa ligne du jeu d'essai (aucune : seuls les rôles all).
  const jeu = lignesDuJeu(modele, essai);
  const structureDe = (ref, x) => {
    if (!x || !cheminDeCloisonnement(modele, ref)) return undefined;
    const ligne = jeu.lignes(ref).find((l) => signatureDeLigne(modele, ref, l) === signatureServie(modele, ref, x));
    return ligne ? structureDeLaLigne(modele, jeu, ref, ligne) : null;
  };
  /** Libellé de la structure de l'enregistrement servi, lu sur le jeu d'essai ; null s'il ne s'y lit pas (aucune structure, libellé calculé). */
  const structureAttendue = (ref, x) => {
    const cle = structureDe(ref, x);
    return cle ? jeu.ligneDe(o.entity, cle)?.[modele.entities[o.entity].display] ?? null : null;
  };
  /** Le persona lit-il à coup sûr la structure au bout du chemin : sans rôle sur les entités traversées, seul le lien se lit, et il suffit. */
  const litLaStructure = (p, ref) => {
    let entite = ref;
    return cheminDeCloisonnement(modele, ref).every((segment, i) => {
      if (i > 0 && (cheminDeCloisonnement(modele, entite) || p.module.some((r) => modele.moduleRoles[r]?.entities?.[entite]))) return false;
      const m = modele.entities[entite].members[segment];
      entite = m.target;
      return !m.hidden;
    });
  };
  const aPortee = (role, ref) => Boolean(cheminDeCloisonnement(modele, ref)) && modele.moduleRoles[role]?.scope !== undefined;
  const reduit = (role, ref) => reserves.has(role) || aPortee(role, ref);
  const porteurs = (role, ref = null, x = null) => personas.filter((p) => p.inclus.includes(role) && roleVaut(modele, organigramme, role, loginDe(p))
    && (!ref || !aPortee(role, ref) || couvre(porteeDuRole(modele, organigramme, role, loginDe(p)), structureDe(ref, x)))).map(loginDe);
  const pourQui = (role, ref) => (reserves.has(role) && aPortee(role, ref) ? 'pour qui il vaut et dont la portée couvre la ligne' : reserves.has(role) ? 'pour qui il vaut' : 'dont la portée couvre la ligne');
  const observer = (w, x) => appel('POST', '/api/essai/observer', { corps: { entity: w.entity, id: x.id, paths: [] } });
  /**
   * Joue la première transition t0 (vers un état de depart, accordée par ses rôles, sans circuit, garde ni
   * réserve au système) qu'un persona peut déclencher sur un enregistrement qu'il voit ; rend { x, persona } après
   * la transition, ou null (le jeu d'essai est alors réinitialisé).
   */
  const jouerVers = async (w, depart) => {
    for (const t0 of w.transitions.filter((x) => depart.includes(x.to) && x.roles?.length && !x.approval && !x.system && !x.when)) {
      for (const persona of personas.filter((p) => t0.roles.some((r) => p.module.includes(r)))) {
        const items = await lister(persona, w.entity);
        const x = (items ?? []).find((e) => t0.from.includes(e[w.stateField]) && (e._allowed?.transitions ?? []).includes(t0.id));
        if (!x) continue;
        const r = await appel('POST', `${cheminDe(w.entity)}/${x.id}/transitions/${t0.id}`, { persona: persona.id, corps: {} });
        if (r.status === 200) return { x, persona, t0 };
        await reinitialiser();
      }
    }
    return null;
  };
  /** Logins des personas que désignent les relations excludeApprovers du circuit sur l'enregistrement servi. */
  const personnesEcartees = async (circuit, x) => {
    const ids = new Set((circuit.excludeApprovers ?? []).map((nom) => x[nom]?.id ?? x[nom]).filter(Boolean));
    const logins = new Set();
    const { entity, login: champ } = modele.app.auth?.user ?? {};
    for (const p of ids.size ? personas : []) {
      const cle = lignesDuJeu(modele, essai).lignes(entity).find((l) => String(l[champ]) === String(loginDe(p)))?.[modele.entities[entity].key];
      const r = cle === undefined ? null : await appel('POST', '/api/essai/resoudre', { corps: { entity, key: cle } });
      if (ids.has(r?.corps?.id)) logins.add(loginDe(p));
    }
    return logins;
  };
  const ecrivainDesRattachements = personas.find((p) => transverses(p).some((r) => ecritLeMembre(modele.moduleRoles[r].entities?.[o.members.entity], o.members.structure)));
  for (const w of modele.workflows) {
    for (const ta of w.transitions.filter((x) => x.approval)) {
      const a = w.approvals?.[ta.approval];
      const etape = a?.steps?.[0];
      if (!etape || etape.when) continue;
      const role = roleDesigne(modele, etape.approver);
      const escalade = etape.onTimeout === 'escalate' && etape.timeout ? roleDesigne(modele, etape.escalateTo) : null;
      if (!(role && reduit(role, w.entity)) && !(escalade && reduit(escalade, w.entity))) continue;
      const nom = `l'étape « ${etape.label ?? 1} »`;
      const ouvert = await jouerVers(w, ta.from);
      if (!ouvert) {
        noter(`${w.entity} : la désignation par ${role && reduit(role, w.entity) ? role : escalade} se joue sur un enregistrement du jeu d'essai (une transition vers ${ta.from.join(', ')} accordée à un persona)`, false,
          'aucun enregistrement du jeu d\'essai ne permet d\'ouvrir le circuit : ajoutez-en un dans l\'état de départ');
        continue;
      }
      const { x, persona, t0 } = ouvert;
      // Personnes écartées par le circuit (excludeApprovers), lues sur la fiche servie.
      const ecartes = await personnesEcartees(a, x);
      const sauf = (logins) => logins.filter((l) => (a.allowSelfApproval || l !== loginDe(persona)) && !ecartes.has(l));
      const designes = role ? sauf(porteurs(role, w.entity, x)) : null;
      if (role && reduit(role, w.entity)) {
        const vu = await observer(w, x);
        noter(`${w.entity} : après ${t0.id} par ${persona.id}, ${nom} attend les porteurs de ${role} ${pourQui(role, w.entity)} (${court(designes)})`,
          vu.status === 200 && court(vu.corps?.awaiting ?? []) === court(designes), vu.status === 200 ? `attendus reçus : ${court(vu.corps?.awaiting ?? [])}` : `réponse : ${dire(vu)}`);
        // Tâche d'un approbateur sur une entité cloisonnée : elle porte la structure de la ligne (docs/conception-structure-des-taches.md).
        const attendue = structureAttendue(w.entity, x);
        const approbateur = attendue ? personas.find((p) => designes.includes(loginDe(p)) && litLaStructure(p, w.entity)) : null;
        if (approbateur) {
          const r = await appel('GET', '/api/tasks', { persona: approbateur.id });
          const tache = (r.corps?.items ?? []).find((t) => t.record?.id === x.id);
          noter(`${w.entity} : la tâche de ${approbateur.id} sur ${nom} porte la structure de la ligne (${attendue})`, tache?.structure?._display === attendue,
            tache ? `structure reçue : ${JSON.stringify(tache.structure)}` : `aucune tâche sur l'enregistrement ; réponse : ${dire(r)}`);
        }
        // Un approbateur désigné par le seul rôle réservé, muté hors de sa structure après l'ouverture du circuit,
        // ne décide plus : la tâche lui est retirée, canDecide est faux et la décision lui est refusée (403).
        const ecrivain = reserves.has(role) ? ecrivainDesRattachements : null;
        const mute = ecrivain ? personas.find((p) => designes.includes(loginDe(p)) && p.id !== ecrivain.id) : null;
        const ailleurs = mute ? ((await lister(ecrivain, o.entity)) ?? []).find((st) => !structuresDuRole(organigramme, modele.moduleRoles[role].for).has(String(st[cleS]))) : null;
        const fiche = ailleurs ? ((await lister(ecrivain, o.members.entity)) ?? []).find((f) => String(f[login]) === String(loginDe(mute))) : null;
        if (fiche) {
          const m = await appel('PATCH', `${cheminDe(o.members.entity)}/${fiche.id}`, { persona: ecrivain.id, corps: { [o.members.structure]: ailleurs.id } });
          const taches = await appel('GET', '/api/tasks', { persona: mute.id });
          const lu = await appel('GET', `${cheminDe(w.entity)}/${x.id}`, { persona: mute.id });
          const decide = await appel('POST', `${cheminDe(w.entity)}/${x.id}/transitions/${ta.id}`, { persona: mute.id, corps: {} });
          const tacheRestee = (taches.corps?.items ?? []).some((t) => t.record?.id === x.id);
          noter(`${w.entity} : ${mute.id}, approbateur de ${nom} muté par ${ecrivain.id} à ${ailleurs[cleS]} après l'ouverture du circuit, ne décide plus (tâche retirée, canDecide faux, ${ta.id} refusée en 403)`,
            m.status === 200 && taches.status === 200 && !tacheRestee && lu.status === 200 && lu.corps?._approval?.canDecide !== true
              && !(lu.corps?._allowed?.transitions ?? []).includes(ta.id) && decide.status === 403,
            `mutation : ${dire(m)} ; tâche restée : ${tacheRestee} ; fiche : ${dire(lu)}, canDecide ${JSON.stringify(lu.corps?._approval?.canDecide)}, transitions ${JSON.stringify(lu.corps?._allowed?.transitions ?? [])} ; décision : ${dire(decide)}`);
        }
      }
      if (escalade && reduit(escalade, w.entity)) {
        await reinitialiser();
        const encore = await jouerVers(w, ta.from);
        if (encore) {
          // Les attendus d'avant l'escalade se calculent du jeu d'essai quand l'approbateur est un rôle ; sinon (désignation
          // par une personne ou une règle propre), on les lit, puisqu'ils ne sont pas ce que ce contrôle vérifie.
          const alors = await personnesEcartees(a, encore.x);
          const saufLui = (logins) => logins.filter((l) => (a.allowSelfApproval || l !== loginDe(encore.persona)) && !alors.has(l));
          const avant = role ? saufLui(porteurs(role, w.entity, encore.x)) : ((await observer(w, encore.x)).corps?.awaiting ?? []);
          const r = await appel('POST', '/api/essai/horloge', { corps: { avancer: etape.timeout } });
          const vu = await observer(w, encore.x);
          const attendus = [...new Set([...avant, ...saufLui(porteurs(escalade, w.entity, encore.x))])];
          noter(`${w.entity} : ${etape.timeout} après ${encore.t0.id} par ${encore.persona.id}, ${nom} s'escalade aux porteurs de ${escalade} ${pourQui(escalade, w.entity)} (${court(attendus)})`,
            r.status === 200 && vu.status === 200 && court(vu.corps?.awaiting ?? []) === court(attendus), vu.status === 200 ? `attendus reçus : ${court(vu.corps?.awaiting ?? [])} ; horloge : ${dire(r)}` : `réponse : ${dire(vu)}`);
        }
      }
      await reinitialiser();
    }
    // Notification d'une transition (onComplete) adressée à un rôle réservé : à ses porteurs pour qui il vaut.
    for (const t of w.transitions.filter((x) => x.roles?.length && !x.approval && !x.system && !x.when)) {
      const avis = (t.onComplete ?? []).map((act) => act.notify).filter((n) => n && typeof n.to?.role === 'string' && reduit(n.to.role, w.entity));
      if (!avis.length) continue;
      let joue = false;
      for (const persona of personas.filter((p) => t.roles.some((r) => p.module.includes(r)))) {
        let x = ((await lister(persona, w.entity)) ?? []).find((e) => t.from.includes(e[w.stateField]) && (e._allowed?.transitions ?? []).includes(t.id));
        if (!x) {
          if (!(await jouerVers(w, t.from))) continue;
          x = ((await lister(persona, w.entity)) ?? []).find((e) => t.from.includes(e[w.stateField]) && (e._allowed?.transitions ?? []).includes(t.id));
          if (!x) { await reinitialiser(); continue; }
        }
        const depuis = (await appel('GET', '/api/essai/notifications', {})).corps?.total ?? 0;
        const r = await appel('POST', `${cheminDe(w.entity)}/${x.id}/transitions/${t.id}`, { persona: persona.id, corps: {} });
        const journal = await appel('GET', '/api/essai/notifications', { requete: { depuis } });
        for (const n of avis) {
          const recus = (journal.corps?.items ?? []).filter((y) => y.template === n.template).map((y) => y.to);
          const attendus = porteurs(n.to.role, w.entity, x);
          noter(`${w.entity} : après ${t.id} par ${persona.id}, la notification ${n.template} va aux porteurs de ${n.to.role} ${pourQui(n.to.role, w.entity)} (${court(attendus)})`,
            r.status === 200 && journal.status === 200 && court(recus) === court(attendus), `transition : ${dire(r)} ; destinataires reçus : ${court(recus)}`);
        }
        await reinitialiser();
        joue = true;
        break;
      }
      if (!joue) noter(`${w.entity} : la notification de ${t.id} se joue sur un enregistrement du jeu d'essai (un persona qui la déclenche)`, false,
        'aucun enregistrement du jeu d\'essai ne permet de déclencher la transition : ajoutez-en un dans l\'état de départ');
    }
  }

  // 4. Écriture de l'organisation (décision 5) et changement de rattachement d'une requête à l'autre (rôles
  // réservés ; avec une portée seulement, la garde se contrôle de même : personne ne touche à son rattachement).
  const ecrivainDesStructures = personas.find((p) => transverses(p).some((r) => ecritLeMembre(modele.moduleRoles[r].entities?.[o.entity], o.parent)));
  if (ecrivainDesRattachements) {
    const p = ecrivainDesRattachements;
    const fiches = await lister(p, o.members.entity) ?? [];
    const structures = await lister(p, o.entity) ?? [];
    const idDe = (cle) => structures.find((s) => String(s[cleS]) === String(cle))?.id ?? null;
    const sienne = fiches.find((f) => String(f[login]) === String(loginDe(p)));
    const autre = sienne ? structures.find((s) => s.id !== (sienne[o.members.structure]?.id ?? sienne[o.members.structure])) : null;
    if (sienne && autre) {
      const r = await appel('PATCH', `${cheminDe(o.members.entity)}/${sienne.id}`, { persona: p.id, corps: { [o.members.structure]: autre.id } });
      noter(`${p.id} ne modifie pas son propre rattachement (403), malgré son droit d'écrire celui des autres`, r.status === 403, `réponse : ${dire(r)}`);
      if (r.status < 400) await reinitialiser();
    }
    // Le rattachement d'une session se lit par son identifiant de connexion : le changer sur sa fiche, ou donner le
    // sien à la fiche d'un autre, c'est changer de rattachement (403), si le persona écrit cet identifiant.
    const ecritLogin = login && transverses(p).some((r) => ecritLeMembre(modele.moduleRoles[r].entities?.[o.members.entity], login));
    const autreFiche = fiches.find((f) => f !== sienne && valeurDe(f[o.members.structure]) !== null && String(f[login]) !== String(loginDe(p)));
    if (ecritLogin && sienne) {
      const r = await appel('PATCH', `${cheminDe(o.members.entity)}/${sienne.id}`, { persona: p.id, corps: { [login]: `${loginDe(p)}-ANCIEN` } });
      noter(`${p.id} ne change pas l'identifiant de connexion de sa propre fiche (403) : ce serait quitter son rattachement`, r.status === 403, `réponse : ${dire(r)}`);
      if (r.status < 400) await reinitialiser();
    }
    if (ecritLogin && autreFiche) {
      const r = await appel('PATCH', `${cheminDe(o.members.entity)}/${autreFiche.id}`, { persona: p.id, corps: { [login]: loginDe(p) } });
      noter(`${p.id} ne donne pas son identifiant de connexion à la fiche de ${autreFiche[login]} (403) : ce serait prendre son rattachement`, r.status === 403, `réponse : ${dire(r)}`);
      if (r.status < 400) await reinitialiser();
    }
    // Un persona d'un rôle réservé qui ne vaut pas pour lui, rattaché à la structure du rôle : le rôle vaut dès la requête suivante.
    const q = concernes.find((x) => x.id !== p.id && reservesDe(x).some((r) => !x.module.includes(r)));
    if (q) {
      const role = reservesDe(q).find((r) => !q.module.includes(r));
      const destination = idDe(modele.moduleRoles[role].for.structure);
      const fiche = fiches.find((f) => String(f[login]) === String(loginDe(q)));
      if (destination && fiche) {
        const avant = await appel('GET', '/api/meta/session', { persona: q.id });
        const r = await appel('PATCH', `${cheminDe(o.members.entity)}/${fiche.id}`, { persona: p.id, corps: { [o.members.structure]: destination } });
        const apres = await appel('GET', '/api/meta/session', { persona: q.id });
        noter(`${q.id} : rattaché par ${p.id} à ${modele.moduleRoles[role].for.structure}, il a le rôle ${role} dès la requête suivante`,
          avant.status === 200 && !(avant.corps?.moduleRoles ?? []).includes(role) && r.status === 200 && apres.status === 200 && (apres.corps?.moduleRoles ?? []).includes(role),
          `avant : ${court(avant.corps?.moduleRoles ?? [])} ; écriture : ${dire(r)} ; après : ${court(apres.corps?.moduleRoles ?? [])}`);
        await reinitialiser();
      }
    }
  }
  // Structures qu'un persona ne peut ni déplacer, ni renommer, ni changer de niveau (décision 5) : celles dont
  // dépend son propre rattachement (elle-même comprise) et celles que désigne le for d'un rôle qu'il porte.
  const siennes = (p) => {
    const rattachement = organigramme.rattachement(loginDe(p));
    const designees = new Set(reservesDe(p).map((r) => modele.moduleRoles[r].for.structure));
    const dependDe = (cle) => rattachement !== null && structuresDuRole(organigramme, { structure: cle, includeDescendants: true }).has(rattachement);
    return { rattachement, designees, dependDe, interdite: (cle) => designees.has(cle) || dependDe(cle) };
  };
  if (ecrivainDesStructures) {
    const p = ecrivainDesStructures;
    const structures = await lister(p, o.entity) ?? [];
    const idDe = (cle) => structures.find((s) => String(s[cleS]) === String(cle))?.id ?? null;
    const { interdite } = siennes(p);
    // Une structure et l'un de ses descendants stricts, pris dans l'organigramme du jeu d'essai, hors des siennes.
    let couple = null;
    for (const s of organigramme.index.ordre) {
      if (interdite(s)) continue;
      const d = [...structuresDuRole(organigramme, { structure: s, includeDescendants: true })].find((x) => x !== s);
      if (d && idDe(s) && idDe(d)) { couple = [s, d]; break; }
    }
    if (couple) {
      const r = await appel('PATCH', `${cheminDe(o.entity)}/${idDe(couple[0])}`, { persona: p.id, corps: { [o.parent]: idDe(couple[1]) } });
      noter(`${p.id} : ${couple[0]} ne peut pas dépendre de ${couple[1]}, qui en dépend (422, cycle)`,
        r.status === 422 && (r.corps?.errors ?? []).some((e) => e.path === o.parent && e.code === 'cycle'), `réponse : ${dire(r)}`);
      if (r.status < 400) await reinitialiser();
    }
  }
  // Chaque persona qui écrit l'organigramme : il ne renomme pas la structure de son propre rattachement, ni une
  // structure que désigne un rôle réservé qu'il porte, et ne déplace pas une structure dont dépend son rattachement
  // (403).
  for (const p of personas.filter((x) => transverses(x).some((r) => ecritLeMembre(modele.moduleRoles[r].entities?.[o.entity], o.parent)))) {
    const structures = await lister(p, o.entity) ?? [];
    const idDe = (cle) => structures.find((s) => String(s[cleS]) === String(cle))?.id ?? null;
    const { rattachement, designees, dependDe } = siennes(p);
    const parentDe = (cle) => organigramme.index.parents.get(cle) ?? null;
    const renomme = transverses(p).some((r) => ecritLeMembre(modele.moduleRoles[r].entities?.[o.entity], cleS));
    const essayer = async (description, cle, corps) => {
      const r = await appel('PATCH', `${cheminDe(o.entity)}/${idDe(cle)}`, { persona: p.id, corps });
      noter(description, r.status === 403, `réponse : ${dire(r)}`);
      if (r.status < 400) await reinitialiser();
    };
    if (renomme && rattachement !== null && idDe(rattachement)) {
      await essayer(`${p.id} ne renomme pas ${rattachement}, la structure de son propre rattachement (403)`, rattachement, { [cleS]: `${rattachement}-ANCIENNE` });
    }
    const designee = [...designees].find((c) => idDe(c) && !dependDe(c));
    if (renomme && designee) {
      await essayer(`${p.id} ne renomme pas ${designee}, que désigne un rôle réservé qu'il porte (403)`, designee, { [cleS]: `${designee}-ANCIENNE` });
    }
    // Une structure dont dépend son rattachement et qui a un parent, déplacée sous une structure qui n'en dépend pas.
    const deplacee = organigramme.index.ordre.find((c) => dependDe(c) && parentDe(c) !== null && idDe(c));
    const sous = deplacee ? organigramme.index.ordre.find((c) => idDe(c) && c !== parentDe(deplacee)
      && !structuresDuRole(organigramme, { structure: deplacee, includeDescendants: true }).has(c)) : null;
    if (sous) {
      await essayer(`${p.id} ne déplace pas ${deplacee} sous ${sous} : son propre rattachement en dépend (403)`, deplacee, { [o.parent]: idDe(sous) });
    }
  }
}
