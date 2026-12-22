// « Expliquer un droit » (maquette UX-B, docs/design/maquettes/UX-A-B-C-L5 ; docs/studio.md) : telle personne du jeu
// d'essai peut-elle faire telle action sur tel enregistrement, et pourquoi. La réponse est celle du moteur de
// référence (acces, modifiable, transitionsPermises) ; le raisonnement refait ses contrôles un par un, avec ses
// propres fonctions (rôles réservés, portée, filtre, état, circuit, garde), et s'arrête au premier qui bloque. Si les
// deux ne disaient pas la même chose, seule la réponse du moteur serait rendue, sans raisonnement.
//
// Rien n'est accordé ni écrit ici, et rien n'est simulé : les rattachements et les enregistrements sont ceux du jeu
// d'essai, dans leur état de départ (contexte d'exécution partagé de l'aperçu, apercu.js).
import { cheminDe, ensembleDuRole, filtreDesRoles, rattachementDe, structureDeLEnregistrement } from '../execution/organisation.js';
import { circuitsOuverts, estApprobateur, modifiable, transitionsPermises } from '../execution/workflow.js';
import { dansLaPortee } from '../portee.js';
import { lecteurAvecCatalogue, texteCourtCondition, texteCourtPortee } from '../phrases-cloisonnement.js';
import { adresseDe } from './adresses.js';
import { arbreDesStructures } from './structures.js';

/** Enregistrements proposés au plus : le jeu d'essai est petit ; au-delà, la page dit combien ne sont pas montrés. */
const MAX_ENREGISTREMENTS = 300;
const SIMPLES = { lire: 'Lire', creer: 'Créer', modifier: 'Modifier', supprimer: 'Supprimer' };
const TITRES = {
  roles: 'Ses rôles', droit: 'Le droit sur l\'objet', portee: 'La structure', filtre: 'La condition sur les enregistrements',
  etat: 'L\'état', circuit: 'Le circuit d\'approbation', condition: 'La condition de l\'action',
};

const g = (t) => `« ${t} »`;
const liste = (l, dernier = 'et') => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} ${dernier} ${l.at(-1)}`);
const majuscule = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const minuscule = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const phrase = (t) => (/[.!?…]$/.test(t) ? t : `${t}.`);

/**
 * Exécute fn et dit si une règle qui reste à développer a été rencontrée : le moteur lui donne alors un résultat par
 * défaut, sur lequel une explication ne peut pas s'appuyer.
 */
function enNotantLesManques(moteur, fn) {
  const avant = moteur.nonImplementes;
  moteur.nonImplementes = new Set();
  try { return { valeur: fn(), manque: moteur.nonImplementes.size > 0 }; } finally { moteur.nonImplementes = avant; }
}

/** Transitions d'une entité qu'une personne peut déclencher (celles du système exclues) : [{ w, t }]. */
const transitionsDe = (moteur, ref) => (moteur.workflowsDe.get(ref) ?? []).flatMap((w) => w.transitions.filter((t) => !t.system).map((t) => ({ w, t })));

/** Réponse du moteur de référence, sans explication. */
function verdict(moteur, session, ref, action, enr, structure) {
  if (action === 'creer') {
    const createurs = moteur.rolesSur(session, ref).filter((r) => r.droits.create);
    return createurs.some(({ role }) => !cheminDe(moteur.modele, ref) || dansLaPortee(ensembleDuRole(moteur, role, session.login), structure));
  }
  const acces = moteur.acces(session, ref, enr);
  if (!acces.visible) return false;
  if (action === 'lire') return true;
  if (action === 'modifier') return acces.update && modifiable(moteur, ref, enr);
  if (action === 'supprimer') return acces.delete && modifiable(moteur, ref, enr);
  return transitionsPermises(moteur, session, ref, enr, acces).transitions.includes(action);
}

/** Lecture des libellés du contexte : rôle, état, filtre, adresses. */
function lecteur(contexte, espace) {
  const { modele } = contexte;
  const lire = lecteurAvecCatalogue(espace);
  const locaux = new Set(espace.fichiers.get('app.json')?.modules?.local ?? []);
  const arbre = modele.organization ? arbreDesStructures(contexte) : null;
  const structures = arbre?.structures ?? [];
  const libelles = new Map(structures.map((s) => [s.cle, s.libelle]));
  const roleDe = (ref) => modele.moduleRoles[ref];
  // Deux modules peuvent nommer un rôle pareil (« Demandeur ») : le module est alors dit avec lui.
  const vus = Object.values(modele.moduleRoles).map((r) => r.label);
  const homonymes = new Set(vus.filter((l, i) => vus.indexOf(l) !== i));
  return {
    lire,
    structures,
    structure: (id) => structures.find((s) => s.id === String(id)) ?? null,
    role: (ref) => { const r = roleDe(ref); return !r ? ref : homonymes.has(r.label) ? `${r.label} (${modele.modules?.[r.module]?.label ?? r.module})` : r.label ?? ref; },
    adresseRole: (ref) => { const r = roleDe(ref); return r && locaux.has(r.module) ? adresseDe({ sorte: 'role', module: r.module, nom: r.name }) : null; },
    elementRole: (ref) => { const r = roleDe(ref); return r && locaux.has(r.module) ? { sorte: 'role', module: r.module, nom: r.name, libelle: `Rôle ${r.label ?? r.name}` } : null; },
    adresseCycle: (w) => (locaux.has(w.module) ? adresseDe({ sorte: 'cycle', module: w.module, fonctionnalite: w.feature.split(':').pop(), nom: w.id.split('/').pop() }) : null),
    condition: (ref) => texteCourtCondition(roleDe(ref).for, libelles),
    portee: (ref) => (roleDe(ref).scope === undefined ? 'aucune structure déclarée' : minuscule(texteCourtPortee(roleDe(ref).scope, lire))),
    etat: (w, code) => modele.enums[modele.entities[w.entity].members[w.stateField]?.enum]?.values.find((v) => v.code === code)?.label ?? String(code),
    /** Le filtre d'un rôle en mots : la description écrite avec lui, sinon le nom de sa règle. */
    filtre: (role, ref) => {
      const r = roleDe(role);
      const e = modele.entities[ref];
      const droits = lire(`modules/${r.module}/roles.json`)?.roles?.[r.name]?.entities ?? {};
      const source = (droits[e.name] ?? droits[ref])?.filter;
      const spec = r.entities[ref].filter;
      if (source?.description) return source.description;
      if (spec.description) return spec.description;
      if (spec.rule && spec.rule !== 'currentUser') return modele.rules[spec.rule]?.label ?? modele.rules[spec.rule]?.description ?? 'une condition';
      const champ = spec.rule === 'currentUser' ? e.members[spec.with?.field]?.label : null;
      return champ ? `seulement ceux dont ${g(champ)} est la personne connectée` : 'une condition écrite dans le rôle';
    },
  };
}

/**
 * Raisonnement : { oui (true, false, ou null si on ne peut pas savoir), etapes, blocage: clé de l'étape qui bloque,
 * rolesUtiles, dormant }. Une étape : { cle, titre, etat: oui | non | inconnu | sans-effet, phrase, roles: [{ ref,
 * ok: true | false | null, phrase }], adresse? }.
 */
function raisonner(contexte, L, { login, nom, ref, action, enr, structure }) {
  const { modele, moteur } = contexte;
  const session = moteur.session(login);
  const e = modele.entities[ref];
  const tr = SIMPLES[action] ? null : transitionsDe(moteur, ref).find(({ t }) => t.id === action);
  const etapes = [];
  const r = { oui: null, etapes, blocage: null, rolesUtiles: [], dormant: null };
  const finir = (oui, blocage = null) => Object.assign(r, { oui, blocage });
  const noter = (cle, etat, texte, plus = {}) => { etapes.push({ cle, titre: TITRES[cle], etat, phrase: phrase(texte), roles: [], ...plus }); return etat === 'oui' || etat === 'sans-effet'; };

  const etatDe = () => {
    if (action === 'lire' || action === 'creer') return true;
    if (tr) {
      const ok = tr.t.from.includes(enr[tr.w.stateField]);
      const attendus = liste(tr.t.from.map((x) => g(L.etat(tr.w, x))), 'ou');
      return noter('etat', ok ? 'oui' : 'non', ok ? `L'état ${g(L.etat(tr.w, enr[tr.w.stateField]))} le permet` : `L'enregistrement est à l'état ${g(L.etat(tr.w, enr[tr.w.stateField]))}. Il faut l'état ${attendus}`, { adresse: L.adresseCycle(tr.w) });
    }
    const cycles = moteur.workflowsDe.get(ref) ?? [];
    if (!cycles.length) return noter('etat', 'sans-effet', 'Cet objet n\'a pas de cycle de vie');
    const w = cycles.find((x) => !x.editableStates.includes(enr[x.stateField]));
    if (!w) return noter('etat', 'oui', `L'état ${liste(cycles.map((x) => g(L.etat(x, enr[x.stateField]))))} le permet`, { adresse: L.adresseCycle(cycles[0]) });
    const etats = w.editableStates.map((x) => g(L.etat(w, x)));
    return noter('etat', 'non', `L'enregistrement est à l'état ${g(L.etat(w, enr[w.stateField]))}. ${etats.length ? `Il faut l'état ${liste(etats, 'ou')}` : 'Aucun état ne permet de le changer directement'}`, { adresse: L.adresseCycle(w) });
  };
  const conditionDe = () => {
    if (!tr || tr.t.when === undefined) return finir(true);
    const { valeur, manque } = enNotantLesManques(moteur, () => transitionsPermises(moteur, session, ref, enr).unavailable[tr.t.id]);
    if (manque) { noter('condition', 'inconnu', `Une règle de ${g(tr.t.label)} attend d'être développée. Tout le reste est favorable`); return finir(null, 'condition'); }
    if (valeur?.code === 'condition') { noter('condition', 'non', valeur.message, { adresse: L.adresseCycle(tr.w) }); return finir(false, 'condition'); }
    noter('condition', 'oui', `La condition de ${g(tr.t.label)} est remplie`);
    return finir(true);
  };

  // Une décision dans un circuit : le droit vient du circuit, pas d'un rôle.
  const circuits = tr ? circuitsOuverts(moteur, session, enr.id) : [];
  const parCircuit = tr && (tr.t.approval || circuits.some((c) => c.onReject === tr.t.id && c.attend));
  if (parCircuit) {
    if (!etatDe()) return finir(false, 'etat');
    const concernes = circuits.filter((c) => (tr.t.approval ? c.transition === tr.t.id : c.onReject === tr.t.id));
    const enAttente = concernes.flatMap((c) => c.etapes);
    if (concernes.some((c) => c.attend)) {
      const sienne = enAttente.filter((x) => x.approvers.includes(login));
      noter('circuit', 'oui', `L'étape ${liste(sienne.map((x) => g(x.label)))} attend sa décision. Une fois la décision prise, il lui restera la lecture, pas l'action`);
      return conditionDe();
    }
    const designe = enAttente.some((x) => x.approvers.includes(login));
    const qui = [...new Set(enAttente.flatMap((x) => x.approvers))].map((x) => moteur.nomDe(x));
    noter('circuit', 'non', !concernes.length ? 'Aucun circuit d\'approbation n\'est ouvert sur cet enregistrement'
      : designe ? 'Le circuit avait désigné cette personne, mais ne l\'accepte plus : le rôle qui la désignait ne vaut plus ici, ou le circuit l\'écarte'
        : qui.length ? `L'étape ${liste(enAttente.map((x) => g(x.label)))} attend la décision de ${liste(qui, 'ou')}` : `L'étape ${liste(enAttente.map((x) => g(x.label)))} n'a aucun approbateur`);
    return finir(false, 'circuit');
  }

  // Le chemin ordinaire : les rôles de la personne, réduits à chaque étape à ceux qui passent.
  const portes = moteur.annuaire.get(login)?.roles ?? [];
  const droitsDe = (role) => { const d = modele.moduleRoles[role]?.entities?.[ref]; return d && d.access !== 'none' ? d : null; };
  let vifs = portes;
  const filtrer = (cle, juge, dire) => {
    const roles = vifs.map((role) => { const [ok, texte] = juge(role); return { ref: role, ok, phrase: texte }; });
    const passent = roles.filter((x) => x.ok === true).map((x) => x.ref);
    const inconnus = roles.filter((x) => x.ok === null).map((x) => x.ref);
    const etat = passent.length ? 'oui' : inconnus.length ? 'inconnu' : 'non';
    noter(cle, etat, dire(etat, passent, inconnus), { roles });
    vifs = passent;
    r.rolesUtiles = passent.length ? passent : r.rolesUtiles;
    if (etat !== 'oui') finir(etat === 'inconnu' ? null : false, cle);
    return etat === 'oui';
  };
  const parRoles = () => {
    if (!portes.length) { noter('roles', 'non', `${nom} n'a aucun rôle dans cette application`); return finir(false, 'roles'); }
    const vaut = modele.organization ? filtreDesRoles(moteur) : () => true;
    const s = modele.organization ? L.structure(rattachementDe(moteur, login)) : null;
    const sesStructures = s ? `, or ${nom} relève de : ${s.libelle}` : `, or ${nom} n'a pas de structure de rattachement`;
    if (!filtrer('roles', (role) => {
      if (!modele.moduleRoles[role].for) return [true, 'n\'est réservé à aucune structure'];
      const ok = vaut(login, role);
      return [ok, `${L.condition(role)}${ok ? '' : sesStructures}`];
    }, (etat) => (!portes.some((x) => modele.moduleRoles[x].for) ? 'Ses rôles valent partout : aucun n\'est réservé à une structure' : etat === 'oui' ? 'Au moins un de ses rôles vaut pour sa structure' : 'Aucun de ses rôles ne vaut pour sa structure'))) return r;

    const donne = (role) => {
      const d = droitsDe(role);
      if (!d) return [false, 'aucun droit sur cet objet'];
      if (tr?.t.roles.length) { const ok = tr.t.roles.includes(role); return [ok, `${ok ? 'peut' : 'ne peut pas'} faire ${g(tr.t.label)}`]; }
      if (action === 'lire') return [true, d.update ? 'lecture et modification' : 'lecture seule'];
      if (action === 'creer') return [d.create, d.create ? 'peut créer' : 'ne crée pas'];
      if (action === 'supprimer') return [d.delete, d.delete ? 'peut supprimer' : d.update ? 'modifie, mais ne supprime pas' : 'lecture seule'];
      return [d.update, d.update ? 'lecture et modification' : 'lecture seule'];
    };
    const enVigueur = new Set(vifs);
    r.dormant = portes.find((role) => !enVigueur.has(role) && donne(role)[0]) ?? null;
    if (!filtrer('droit', donne, (etat, passent) => (etat === 'oui' ? `Donné par ${liste(passent.map((x) => g(L.role(x))))}`
      : r.dormant ? `${g(L.role(r.dormant))} le donnerait, mais ce rôle ne vaut pas dans sa structure. Ses autres rôles ne le donnent pas`
        : 'Aucun de ses rôles en vigueur ne donne ce droit'))) return r;
    r.dormant = null;

    if (!cheminDe(modele, ref)) noter('portee', 'sans-effet', 'Cet objet n\'est pas réparti par structure : cette étape ne retire rien');
    else {
      const id = action === 'creer' ? structure : structureDeLEnregistrement(moteur, ref, enr);
      const nom = L.structure(id)?.libelle;
      if (!filtrer('portee', (role) => [dansLaPortee(ensembleDuRole(moteur, role, login), id), L.portee(role)],
        (etat) => (etat === 'oui' ? (nom ? `${nom} fait partie des structures couvertes` : 'Sans structure : seul un rôle qui couvre toutes les structures passe')
          : `${action === 'creer' ? '' : nom ? `Cet enregistrement appartient à : ${nom}. ` : ''}${nom ? 'Cette structure est hors de ce que ses rôles couvrent' : 'Cet enregistrement n\'a pas de structure : seul un rôle qui couvre toutes les structures le voit'}`))) return r;
    }

    const avecFiltre = vifs.filter((role) => droitsDe(role).filter);
    if (!avecFiltre.length) noter('filtre', 'sans-effet', 'Aucune condition particulière');
    else if (action === 'creer') {
      noter('filtre', 'sans-effet', 'Elle sera vérifiée au moment d\'enregistrer, sur les valeurs saisies', { roles: avecFiltre.map((role) => ({ ref: role, ok: null, phrase: minuscule(L.filtre(role, ref)) })) });
    } else {
      const vue = moteur.vue(ref, enr, session);
      if (!filtrer('filtre', (role) => {
        const d = droitsDe(role);
        if (!d.filter) return [true, 'sans condition'];
        const { valeur, manque } = enNotantLesManques(moteur, () => moteur.satisfait(moteur.filtreDuRole(d.filter, session), vue, session));
        return [manque ? null : valeur, minuscule(L.filtre(role, ref))];
      }, (etat) => ({ oui: 'Cet enregistrement remplit la condition', non: 'Cet enregistrement ne remplit pas la condition', inconnu: 'Cette condition attend d\'être développée : on ne peut pas répondre à coup sûr' }[etat]))) return r;
    }
    if (action === 'lire' || action === 'creer') return finir(true);
    if (!etatDe()) return finir(false, 'etat');
    return conditionDe();
  };
  parRoles();
  // Sans rôle qui le montre, un approbateur désigné lit quand même le dossier.
  if (r.oui !== true && action === 'lire' && estApprobateur(moteur, session, ref, enr.id)) {
    etapes.length = 0;
    noter('circuit', 'oui', 'Un circuit d\'approbation de cet enregistrement a désigné cette personne : elle garde la lecture, même sans rôle qui la donne');
    r.dormant = null;
    r.rolesUtiles = [];
    return finir(true);
  }
  return r;
}

const SUITES = {
  roles: 'aucun de ses rôles ne vaut ici', droit: 'aucun de ses rôles ne donne ce droit', portee: 'la structure est hors de sa portée',
  filtre: 'l\'enregistrement ne remplit pas la condition de ses rôles', etat: 'l\'état ne le permet pas', circuit: 'la décision ne lui revient pas', condition: 'la condition de l\'action n\'est pas remplie',
};

/** Ce qu'il faudrait changer pour que la réponse change, et le rôle à ouvrir. */
function remede(L, r, nom, ref) {
  const role = r.dormant ?? r.etapes.find((x) => x.cle === r.blocage)?.roles.find((x) => x.phrase !== 'aucun droit sur cet objet')?.ref ?? r.rolesUtiles[0] ?? null;
  const texte = {
    roles: `Rattacher ${nom} à une structure où son rôle vaut, élargir le rôle à d'autres structures, ou lui confier un autre rôle.`,
    droit: r.dormant ? `Rattacher ${nom} à une structure où ${g(L.role(r.dormant))} vaut, ou étendre ce rôle à sa structure.` : 'Donner ce droit à l\'un de ses rôles, ou lui confier un rôle qui le donne déjà.',
    portee: 'Élargir les structures couvertes par le rôle, ce qui vaudra pour toutes les personnes qui le portent.',
    filtre: 'Changer la condition du rôle, ce qui vaudra pour toutes les personnes qui le portent.',
    etat: 'Rien à changer dans les droits : il faut que l\'enregistrement change d\'état.',
    circuit: 'Rien à changer dans les droits : c\'est le circuit d\'approbation qui désigne qui décide.',
    condition: 'Rien à changer dans les droits : la condition porte sur l\'enregistrement.',
  }[r.blocage];
  if (!texte) return null;
  const surLesDroits = ['roles', 'droit', 'portee', 'filtre'].includes(r.blocage);
  return { texte, role: surLesDroits && role ? { libelle: L.role(role), adresse: L.adresseRole(role), element: L.elementRole(role) } : null, entite: ref };
}

/**
 * Choix possibles et réponse. demande : { persona, role (référence : à défaut de persona, une personne qui le porte), entite
 * (référence), action, enregistrement, structure (clé, pour une création) } ; un choix absent ou qui n'existe plus prend le premier possible. Rend { indisponible } ou { choix:
 * { personas, entites, actions, enregistrements, enPlus, structures }, demande (complétée), question, reponse: oui |
 * non | inconnue, suite, message, etapes, remede, personne, arbre, qui }.
 */
export function expliquerDroit(contexte, espace, demande = {}) {
  const { modele, essai, moteur } = contexte;
  if (!moteur) return { indisponible: 'essai' };
  const L = lecteur(contexte, espace);
  const personas = Object.entries(essai.personas).map(([id, p]) => ({ id, login: p.login, label: p.label ?? id, roles: moteur.annuaire.get(p.login)?.roles ?? [] })).filter((p) => p.login);
  // Objets qu'au moins un rôle ouvre ; une ligne de composition n'a de droits que par son parent.
  const ouvertes = new Set(Object.values(modele.moduleRoles).flatMap((r) => Object.entries(r.entities ?? {}).filter(([, d]) => d.access !== 'none').map(([ref]) => ref)));
  const entites = Object.entries(modele.entities).filter(([ref]) => ouvertes.has(ref)).map(([ref, e]) => ({ ref, label: e.label?.singular ?? e.name, module: modele.modules?.[e.module]?.label ?? e.module }));
  if (!personas.length || !entites.length) return { indisponible: personas.length ? 'droits' : 'essai' };
  const touche = (p, ref) => p.roles.some((x) => (modele.moduleRoles[x]?.entities?.[ref]?.access ?? 'none') !== 'none');

  let entite = entites.find((x) => x.ref === demande.entite) ?? null;
  const persona = personas.find((p) => p.id === demande.persona) ?? personas.find((p) => demande.role && p.roles.includes(demande.role)) ?? personas.find((p) => (entite ? touche(p, entite.ref) : p.roles.length)) ?? personas[0];
  entite ??= entites.find((x) => touche(persona, x.ref)) ?? entites[0];
  const { ref } = entite;
  const actions = [...Object.entries(SIMPLES).map(([id, label]) => ({ id, label })), ...transitionsDe(moteur, ref).map(({ t }) => ({ id: t.id, label: t.label }))];
  const action = actions.find((x) => x.id === demande.action) ?? actions[0];
  const tous = moteur.magasin.tous(ref).filter((x) => !x._deleted);
  const cycle = (moteur.workflowsDe.get(ref) ?? [])[0];
  const decrire = (x) => ({ id: String(x.id), label: moteur.affichage(ref, x), ...(cycle ? { etat: L.etat(cycle, x[cycle.stateField]) } : {}) });
  const creation = action.id === 'creer';
  const enr = creation ? null : tous.find((x) => String(x.id) === demande.enregistrement) ?? tous[0] ?? null;
  const montres = tous.slice(0, MAX_ENREGISTREMENTS);
  if (enr && !montres.includes(enr)) montres.push(enr);
  const cloisonnee = Boolean(cheminDe(modele, ref));
  const sienne = modele.organization ? L.structure(rattachementDe(moteur, persona.login)) : null;
  const structure = creation && cloisonnee ? L.structures.find((s) => s.cle === demande.structure) ?? sienne ?? L.structures[0] ?? null : null;

  const choix = {
    personas: personas.map(({ id, label }) => ({ id, label })), entites, actions,
    enregistrements: creation ? [] : montres.map(decrire), enPlus: creation ? 0 : tous.length - montres.length,
    structures: creation && cloisonnee ? L.structures.map((s) => ({ cle: s.cle, label: s.libelle })) : [],
  };
  const complete = { persona: persona.id, entite: ref, action: action.id, enregistrement: enr ? String(enr.id) : null, structure: structure?.cle ?? null };
  const personne = { label: persona.label, structure: sienne?.libelle ?? null, roles: (essai.personas[persona.id].roles ?? []).map((x) => modele.roles?.[x]?.label ?? modele.moduleRoles[x]?.label ?? String(x)) };
  if (!creation && !enr) return { choix, demande: complete, personne, vide: true };

  // « Léa Garnier, agent de l'antenne… » : le nom seul dans les phrases (pas de prénom :
  // « Directeur général » n'en a pas).
  const nom = persona.label.split(',')[0].trim();
  const args = { login: persona.login, nom, ref, action: action.id, enr, structure: structure?.id ?? null };
  const session = moteur.session(persona.login);
  const peut = (login) => verdict(moteur, moteur.session(login), ref, action.id, enr, args.structure);
  const r = raisonner(contexte, L, args);
  const reel = peut(persona.login);
  const sur = r.oui === null || r.oui === reel;
  const reponse = !sur ? (reel ? 'oui' : 'non') : r.oui === null ? 'inconnue' : r.oui ? 'oui' : 'non';

  // Les étapes que l'arrêt a laissées de côté, dites comme telles.
  const prevues = r.etapes[0]?.cle === 'etat' || r.etapes[0]?.cle === 'circuit' ? ['etat', 'circuit', 'condition'] : ['roles', 'droit', 'portee', 'filtre', 'etat', 'condition'];
  const avecCondition = transitionsDe(moteur, ref).some(({ t }) => t.id === action.id && t.when !== undefined);
  const suivantes = r.oui === true || !sur ? [] : prevues.slice(prevues.indexOf(r.blocage) + 1).filter((k) => !(k === 'etat' && ['lire', 'creer'].includes(action.id)) && !(k === 'condition' && !avecCondition));
  const etapes = sur ? [
    ...r.etapes.map(({ roles, ...x }) => ({ ...x, roles: roles.map((y) => ({ label: L.role(y.ref), adresse: L.adresseRole(y.ref), ok: y.ok, phrase: y.phrase })) })),
    ...suivantes.map((cle) => ({ cle, titre: TITRES[cle], etat: 'non-examine', phrase: 'Non examiné : la réponse est déjà donnée plus haut.', roles: [] })),
  ] : [];

  const lu = creation ? null : moteur.acces(session, ref, enr).visible;
  const sujet = creation ? `créer : ${entite.label}${structure ? `, dans ${structure.libelle}` : ''}` : `${SIMPLES[action.id] ? minuscule(action.label) : `faire ${g(action.label)} sur`} ${g(moteur.affichage(ref, enr))} (${minuscule(entite.label)})`;
  const bouton = creation ? 'Nouveau' : action.label;
  const message = reponse === 'inconnue' ? 'Dans l\'application, la réponse dépendra de la règle une fois développée.'
    : reponse === 'oui' ? (action.id === 'lire' ? `Dans l'application, ${nom} voit cet enregistrement et peut l'ouvrir.` : creation ? `Dans l'application, ${nom} peut enregistrer un nouvel élément, si les valeurs saisies sont valides.` : `Dans l'application, l'action ${g(bouton)} lui est proposée.`)
      : creation ? `Dans l'application, ${nom} ne peut pas enregistrer cet élément.`
        : !lu ? (moteur.rolesSur(session, ref).length ? 'Dans l\'application, cet enregistrement n\'apparaît pas dans ses listes. Par son adresse directe, la réponse est « introuvable », sans dire qu\'il existe.' : 'Dans l\'application, aucun enregistrement de cet objet ne lui est montré.')
          : `Dans l'application, ${nom} voit cet enregistrement, mais l'action ${g(bouton)} ne lui est pas proposée.`;
  const parQui = r.etapes.some((x) => x.cle === 'circuit' && x.etat === 'oui') ? 'par le circuit d\'approbation' : r.rolesUtiles.length ? `par le rôle ${g(L.role(r.rolesUtiles[0]))}` : '';
  const suite = !sur ? '' : reponse === 'oui' ? parQui : reponse === 'inconnue' ? 'une règle attend d\'être développée' : r.blocage === 'droit' && r.dormant ? 'le rôle qu\'il faut ne vaut pas dans sa structure' : r.blocage === 'roles' && !persona.roles.length ? 'cette personne n\'a aucun rôle' : SUITES[r.blocage];

  // Structures où la personne voit des enregistrements de cet objet, tous rôles réunis.
  let arbre = null;
  if (cloisonnee) {
    const ensembles = moteur.rolesSur(session, ref).map(({ role }) => ensembleDuRole(moteur, role, persona.login));
    const idEnr = creation ? structure?.id : structureDeLEnregistrement(moteur, ref, enr);
    arbre = L.structures.map((s) => ({ label: s.libelle, profondeur: s.profondeur, couverte: ensembles.some((x) => dansLaPortee(x, s.id)), sienne: s.id === sienne?.id, enregistrement: s.id === String(idEnr) }));
  }
  const qui = personas.filter((p) => peut(p.login)).map((p) => ({ id: p.id, label: p.label, structure: modele.organization ? L.structure(rattachementDe(moteur, p.login))?.libelle ?? null : null }));
  return {
    choix, demande: complete, personne,
    question: `Est-ce que ${nom} peut ${sujet} ?`,
    reponse, suite, message, etapes,
    remede: reponse === 'non' && sur ? remede(L, r, nom, ref) : null,
    arbre, qui,
  };
}
