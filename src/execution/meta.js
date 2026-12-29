// Métadonnées servies aux interfaces (docs/contrat-api.md, « Métadonnées ») : le modèle vu par
// l'utilisateur courant, dont on a retiré ce à quoi il n'a pas droit. Une interface générique affiche
// l'application à partir de ce seul document.
import { avecReprises, reprisesPermises } from './reprise.js';
import { estObjet, sansVide } from './commun.js';
import { calculable, premierIllisible } from './agregats.js';
import { avecParametres, modifiables } from './parametres.js';
import { avecRemplacements, metaRemplacements } from './remplacements.js';
import { documentsDeLEntite } from './documents.js';
import * as journal from './journal.js';

/** Chemin anonyme d'une ressource du système de design (docs/contrat-api.md, « Métadonnées »). */
export const cheminDeRessourceDuTheme = (empreinte) => `/api/meta/assets/${empreinte}`;

/**
 * Réglages d'apparence de l'application, absents des métadonnées s'ils sont vides (comme sur toute cible). Le logo et
 * la police, ressources du modèle ({ resource, mediaType }), sont servis comme chemins /api/meta/assets/<empreinte>.
 */
function apparence(app) {
  const design = app.designSystem;
  if (!design || !Object.keys(design).length) return undefined;
  const sortie = {};
  for (const [cle, valeur] of Object.entries(design)) {
    sortie[cle] = (cle === 'logo' || cle === 'font') && estObjet(valeur) ? cheminDeRessourceDuTheme(valeur.resource) : valeur;
  }
  return sortie;
}

/** Empreintes des ressources citées par le système de design (logo, police) : seules servies par /api/meta/assets. */
export function ressourcesDuTheme(modele) {
  const design = modele.app?.designSystem ?? {};
  return new Map(['logo', 'font'].filter((cle) => estObjet(design[cle])).map((cle) => [design[cle].resource, design[cle].mediaType]));
}

export const FORMAT_META = 'defar-meta/1';

/** Anonyme : de quoi afficher la page de connexion. */
export function metaPublique(moteur) {
  const { app } = moteur.modele;
  return sansVide({
    name: app.name,
    label: app.label,
    version: app.version,
    locale: app.locale,
    designSystem: apparence(app),
    // Thème de l'organisation : réglage de l'installation, pas du modèle ; absent avec le thème standard.
    theme: moteur.theme ?? undefined,
    // En production, l'émetteur et le client OIDC viennent de la configuration du serveur, pas du modèle.
    auth: moteur.modeEssai ? { mode: 'essai' } : { mode: 'oidc', issuer: moteur.oidc?.issuer ?? null, clientId: moteur.oidc?.clientId ?? null, scope: moteur.oidc?.scope ?? 'openid profile' },
    trial: Boolean(moteur.modeEssai),
  });
}

/** Utilisateur courant : identité, rôles, enregistrement lié. */
export function metaSession(moteur, session) {
  const u = moteur.modele.app.auth?.user;
  const enr = moteur.enregistrementUtilisateur(session.login);
  return {
    id: session.id,
    login: session.login,
    label: moteur.nomDe(session.login),
    description: session.label,
    roles: session.appRoles,
    moduleRoles: session.roles,
    userEntity: u?.entity ?? null,
    record: enr ? { id: enr.id, _display: moteur.affichage(u.entity, enr) } : null,
    // Reprise de données : vrai quand au moins une reprise est permise (entrée de menu du client) ; absent sans reprise
    // au modèle, pour que le document reste celui que les cibles reproduisent.
    ...(avecReprises(moteur) ? { imports: reprisesPermises(moteur, session).length > 0 } : {}),
  };
}

/**
 * Contenu d'un écran sans les composants réservés à des rôles que l'utilisateur n'a pas, ni les
 * composants agrégés qu'il ne pourrait pas calculer (entité sans accès, attribut cité non lisible partout).
 */
export function filtrerContenu(contenu, roles, agregeable = () => true, placable = () => true) {
  const noeud = (n) => {
    if (!estObjet(n)) return n;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (Array.isArray(corps)) return { [nom]: liste(corps) };
    if (!estObjet(corps)) return n;
    if (Array.isArray(corps.roles) && !corps.roles.some((r) => roles.has(r))) return null;
    if (corps.measure !== undefined && !agregeable(corps)) return null;
    if ((nom === 'calendar' || nom === 'wf-calendar') && !placable(corps)) return null;
    const copie = { ...corps };
    if (copie.content !== undefined) copie.content = Array.isArray(copie.content) ? liste(copie.content) : noeud(copie.content);
    if (copie.slots) copie.slots = Object.fromEntries(Object.entries(copie.slots).map(([s, c]) => [s, Array.isArray(c) ? liste(c) : noeud(c)]));
    return { [nom]: copie };
  };
  const liste = (l) => l.map(noeud).filter((x) => x !== null);
  return Array.isArray(contenu) ? liste(contenu) : noeud(contenu);
}

/**
 * Un calendrier est-il servi à l'utilisateur ? (docs/execution.md, « Calendrier ») Il lui faut un rôle
 * sur l'entité ; le premier membre de from et de to lisible par chacun de ses rôles sur l'entité (le
 * niveau d'un membre se juge enregistrement par enregistrement : sans cela, des éléments arriveraient
 * sans date) ; lane lisible selon la règle des listes (premier membre par au moins un rôle, la suite
 * comme « Chemins à travers les relations »).
 */
export function placable(moteur, session, ref, corps) {
  if (!ref || !moteur.modele.entities[ref]) return false;
  if (session.systeme) return true;
  if (!moteur.rolesSur(session, ref).length) return false;
  const periode = [corps.from, corps.to].filter((c) => typeof c === 'string').map((c) => c.split('.')[0]);
  if (premierIllisible(moteur, session, ref, periode) !== null) return false;
  if (typeof corps.lane === 'string') {
    const [premier] = corps.lane.split('.');
    if (moteur.niveauEntite(session, ref, premier) === 'none') return false;
    if (moteur.suiteIllisible(session, ref, corps.lane)) return false;
  }
  return true;
}

/** Le modèle vu par l'utilisateur : menu, écrans, entités, énumérations, workflows. */
export function metaApplication(moteur, session) {
  const { modele } = moteur;
  const fonctionnalites = moteur.fonctionnalitesDe(session);
  const roles = new Set(session.roles);

  const entites = {};
  for (const [ref, e] of Object.entries(modele.entities)) {
    const droits = moteur.rolesSur(session, ref).map((r) => r.droits);
    if (!droits.length) continue;
    const membres = {};
    for (const [nom, m] of Object.entries(e.members)) {
      if (m.hidden) continue;
      const access = moteur.niveauEntite(session, ref, nom);
      if (access === 'none') continue;
      const calcule = m.kind === 'attribute' && Boolean(m.computed);
      const { computed, hidden, historyValues, ...reste } = m;
      membres[nom] = sansVide({
        ...reste,
        computed: calcule || undefined,
        default: estObjet(m.default) ? undefined : m.default,
        // Lecture seule pour l'utilisateur : droit de lecture, attribut calculé, en lecture seule ou état du workflow.
        access: access === 'write' && !calcule && !m.readOnly && !m.state ? 'write' : 'read',
      });
    }
    entites[ref] = sansVide({
      module: e.module,
      name: e.name,
      label: e.label,
      description: e.description,
      display: e.display,
      key: e.key,
      referenceList: e.referenceList || undefined,
      behaviors: e.behaviors,
      access: droits.some((d) => d.access === 'write') ? 'write' : 'read',
      create: droits.some((d) => d.create),
      update: droits.some((d) => d.update),
      delete: droits.some((d) => d.delete),
      members: membres,
      workflows: e.workflows,
      // Journal des modifications (docs/contrat-api.md) : présent si un rôle de la session le lit.
      changes: journal.lecteur(moteur, session, ref) || undefined,
      entityChanges: journal.lecteurDeLEntite(moteur, session, ref) || undefined,
      // Documents de l'entité (docs/contrat-api.md, « Documents ») : nom et libellé ; ce que la session peut obtenir
      // sur un enregistrement se lit dans son _allowed.documents.
      documents: documentsDeLEntite(moteur, ref).length ? documentsDeLEntite(moteur, ref).map(([, d]) => ({ name: d.name, label: d.label })) : undefined,
    });
  }

  // Les lignes d'une composition se lisent et se saisissent avec leur parent : leur entité est servie
  // avec le niveau d'accès de la composition, même si aucun rôle ne la cite (sinon aucun client ne
  // pourrait saisir les lignes). Un niveau explicite donné par un rôle l'emporte.
  const aServir = Object.keys(entites);
  while (aServir.length) {
    const parent = aServir.shift();
    for (const [nom, m] of Object.entries(modele.entities[parent].members)) {
      const servi = entites[parent].members[nom];
      if (m.kind !== 'relation' || !m.composition || !servi || entites[m.target]) continue;
      const e = modele.entities[m.target];
      const ecriture = servi.access === 'write';
      const membres = {};
      for (const [n, x] of Object.entries(e.members)) {
        // Le lien vers le parent est technique : le client ne le voit ni ne l'écrit.
        if (x.hidden || (x.kind === 'relation' && x.target === parent && (x.inverse === nom || m.inverse === n))) continue;
        const calcule = x.kind === 'attribute' && Boolean(x.computed);
        const { computed, hidden, historyValues, ...reste } = x;
        membres[n] = sansVide({
          ...reste,
          computed: calcule || undefined,
          default: estObjet(x.default) ? undefined : x.default,
          access: ecriture && !calcule && !x.readOnly && !x.state ? 'write' : 'read',
        });
      }
      entites[m.target] = sansVide({
        module: e.module,
        name: e.name,
        label: e.label,
        description: e.description,
        display: e.display,
        key: e.key,
        behaviors: e.behaviors,
        access: ecriture ? 'write' : 'read',
        create: ecriture,
        update: ecriture,
        delete: ecriture,
        members: membres,
        compositionOf: `${parent}.${nom}`,
      });
      aServir.push(m.target);
    }
  }

  const ecrans = {};
  for (const [ref, s] of Object.entries(modele.screens)) {
    if (!fonctionnalites.has(s.feature)) continue;
    ecrans[ref] = {
      ...s,
      content: filtrerContenu(s.content, roles, (corps) => calculable(moteur, session, corps.entity ?? s.entity, corps), (corps) => placable(moteur, session, corps.entity ?? s.entity, corps)),
    };
  }

  const menu = [];
  for (const groupe of modele.menu) {
    const items = groupe.items.filter((i) => fonctionnalites.has(i.feature) && ecrans[i.screen]);
    if (items.length) menu.push({ ...groupe, items });
  }

  const enumerations = {};
  for (const e of Object.values(entites)) {
    for (const m of Object.values(e.members)) if (m.enum && modele.enums[m.enum]) enumerations[m.enum] = modele.enums[m.enum];
  }
  // Puis celles des paramètres applicatifs, que tout utilisateur connecté lit : la page /parametres du
  // client écrit leurs libellés et propose leurs codes, même si aucun membre servi ne les cite.
  for (const def of Object.values(modele.settings ?? {})) if (def.enum && modele.enums[def.enum]) enumerations[def.enum] ??= modele.enums[def.enum];

  const workflows = modele.workflows.filter((w) => entites[w.entity]).map((w) => ({
    id: w.id,
    label: w.label,
    entity: w.entity,
    stateField: w.stateField,
    initial: w.initial,
    final: w.final,
    editableStates: w.editableStates,
    transitions: w.transitions.map((t) => sansVide({
      id: t.id,
      label: t.label,
      from: t.from,
      to: t.to,
      requires: t.requires,
      approval: t.approval ?? undefined,
      bulk: t.bulk || undefined,
      reject: Object.values(w.approvals).some((c) => c.onReject === t.id) || undefined,
    })),
  }));

  return {
    format: FORMAT_META,
    // Formats d'export d'un tableau écrits par le serveur (docs/contrat-api.md, « Export d'un tableau »).
    exports: ['xlsx', 'csv'],
    app: sansVide({ name: modele.app.name, label: modele.app.label, version: modele.app.version, locale: modele.app.locale, designSystem: apparence(modele.app) }),
    modules: Object.fromEntries(Object.entries(modele.modules).map(([nom, m]) => [nom, { label: m.label }])),
    menu,
    features: Object.fromEntries(Object.entries(modele.features).filter(([ref]) => fonctionnalites.has(ref)).map(([ref, f]) => [ref, sansVide({ label: f.label, description: f.description, screens: f.screens.filter((s) => ecrans[s]) })])),
    screens: ecrans,
    entities: entites,
    enums: enumerations,
    workflows,
    // Dessins des icônes de l'application (docs/icones.md) : les mêmes pour tous, sans dire où ils servent.
    ...(modele.icons ? { icons: modele.icons } : {}),
    // Paramètres applicatifs que l'utilisateur peut modifier (entrée de menu /parametres) : clé absente
    // si le modèle n'en déclare aucun, pour qu'un modèle sans paramètre serve les mêmes métadonnées.
    ...(avecParametres(moteur) ? { settings: modifiables(moteur, session) } : {}),
    // Remplacements (page /remplacements du client) : clé absente si aucun circuit n'admet de remplaçant.
    ...(avecRemplacements(moteur) ? { replacements: metaRemplacements(moteur, session) } : {}),
  };
}
