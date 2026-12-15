// Reprises de données au validateur (docs/conception-reprise.md, sections 0 et 5 ; docs/validateur.md, « Reprises de
// données ») : imports.json (entité visée et niveau d'export, identité, colonnes, constantes, conversions, états admis,
// circuits, exemptions, structure d'une entité cloisonnée, options exceptionnelles) et rubrique imports de roles.json
// (reprise connue, rôle sans for, de portée all, sans filter) ; droit d'écriture de l'entité et de ses membres repris.
import { entitesCloisonnees } from './validateur-organisation.js';
import { pointeur } from './anomalies.js';
import { citerRessource } from './validateur-ressources.js';

const VERS_UN = new Set(['manyToOne', 'oneToOne']);
const NOMBRES = new Set(['integer', 'decimal', 'amount']);
const DATES = new Set(['date', 'datetime']);
const TYPES_NON_REPRIS = new Set(['file', 'image']);
const TYPES_DE_CLE = new Set(['text', 'integer', 'date']);
const qualifier = (m, ref) => (ref.includes(':') ? ref : `${m.nom}:${ref}`);
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** Entité visée d'une reprise : { m, entite, nom, locale } ou { code, message }. */
function entiteVisee(v, m, ref) {
  if (!ref.includes(':')) {
    const entite = m.domain?.entities?.[ref];
    return entite ? { m, entite, nom: ref, locale: true } : { code: 'reprise-entite-inconnue', message: `l'entité « ${ref} » n'existe pas dans le module « ${m.nom} »` };
  }
  const [nomModule, nom] = ref.split(':');
  if (!(m.module.dependsOn ?? []).some((d) => d.module === nomModule)) {
    return { code: 'reprise-entite-inconnue', message: `« ${ref} » : le module « ${nomModule} » n'est pas une dépendance déclarée de « ${m.nom} »` };
  }
  const mc = v.examinable(nomModule);
  if (!mc) return null; // module non vérifiable : catalogue-non-verifie le dit
  const entite = mc.domain?.entities?.[nom];
  const acces = mc.module.exports?.entities?.[nom];
  if (!entite || !acces) return { code: 'reprise-entite-inconnue', message: `« ${ref} » n'est pas une entité exportée par « ${nomModule} »` };
  if (acces !== 'write') {
    return { code: 'reprise-entite-en-lecture', message: `« ${ref} » est exportée en lecture seule par « ${nomModule} » : une reprise demande un export en write` };
  }
  return { m: mc, entite, nom, locale: false };
}

/** Membre de l'entité : { def, relation } ou null. */
function membreDe(entite, nom) {
  if (Object.hasOwn(entite.attributes ?? {}, nom)) return { def: entite.attributes[nom], relation: false };
  if (Object.hasOwn(entite.relations ?? {}, nom)) return { def: entite.relations[nom], relation: true };
  return null;
}

/** Cycles de vie de l'entité dans son module : [{ stateField, approbations: Set(états de départ d'une transition à approbation), editableStates }]. */
function cyclesDe(mv, nomEntite) {
  const cycles = [];
  for (const f of mv.features.values()) {
    for (const { document: d } of f.elements?.values() ?? []) {
      if (d?.type !== 'workflow' || d.entity !== nomEntite || typeof d.stateField !== 'string') continue;
      const attente = new Set();
      for (const t of d.transitions ?? []) {
        if (!t.approval) continue;
        for (const de of [].concat(t.from ?? [])) attente.add(de);
      }
      cycles.push({ stateField: d.stateField, attente, editableStates: d.editableStates });
    }
  }
  return cycles;
}

/** Codes d'une énumération du module de l'entité. */
function codesDe(mv, ref) {
  if (typeof ref !== 'string') return null;
  const [nomModule, nom] = ref.includes(':') ? ref.split(':') : [mv.nom, ref];
  const def = mv.nom === nomModule ? mv.domain?.enums?.[nom] : null;
  if (!def) return null;
  return Array.isArray(def) ? def.map((x) => (typeof x === 'string' ? x : x.code)) : (def.values ?? []).map((x) => x.code);
}

/** Règles validation nommées du module, par nom : { entity }. */
function reglesDeValidation(mv) {
  const regles = new Map();
  for (const f of mv.features.values()) {
    for (const [nom, r] of Object.entries(f.rules?.document?.rules ?? {})) if (r?.usage === 'validation') regles.set(nom, r);
  }
  return regles;
}

/** Droits d'un rôle sur une entité de son module : { acces, attributs, create, update, filter } ou null. */
function droitsSur(role, nomEntite) {
  const d = role.entities?.[nomEntite];
  if (d === undefined) return null;
  if (typeof d === 'string') return { acces: d, attributs: {}, create: true, update: true, filter: undefined };
  return { acces: d.access, attributs: d.attributes ?? {}, create: d.create !== false, update: d.update !== false, filter: d.filter };
}

const sansPortee = (role) => role.scope === undefined || role.scope === 'all';

export function verifierReprises(v, m) {
  const reprises = m.imports?.imports ?? {};
  const fichier = m.fichiers.imports;
  const cloisonnees = Object.keys(reprises).length ? entitesCloisonnees(v) : new Map();
  for (const [nomReprise, r] of Object.entries(reprises)) {
    const base = `/imports/${nomReprise}`;
    const visee = entiteVisee(v, m, r.entity);
    if (!visee) continue;
    if (visee.code) { v.erreur(visee.code, fichier, `${base}/entity`, visee.message); continue; }
    const { m: mv, entite, nom: nomEntite } = visee;
    const cycles = cyclesDe(mv, nomEntite);
    const champsEtat = new Set(cycles.map((c) => c.stateField));
    const repris = new Map(); // membre → { chemin, colonne? }

    const controlerMembre = (nom, chemin) => {
      const membre = membreDe(entite, nom);
      if (!membre) { v.erreur('reprise-membre-inconnu', fichier, chemin, `« ${nom} » n'est ni un attribut ni une relation de « ${nomEntite} »`); return null; }
      const { def, relation } = membre;
      if (!relation && def.computed !== undefined) { v.erreur('reprise-membre-inconnu', fichier, chemin, `« ${nom} » est calculé : il ne se reprend pas`); return null; }
      if (!relation && TYPES_NON_REPRIS.has(def.type)) { v.erreur('reprise-membre-inconnu', fichier, chemin, `« ${nom} » est un fichier : les pièces jointes de l'ancien outil ne se reprennent pas`); return null; }
      if (relation) {
        if (def.kind === 'oneToMany') { v.erreur('reprise-membre-inconnu', fichier, chemin, `« ${nom} » est une relation vers plusieurs enregistrements qui la portent : elle ne se reprend pas`); return null; }
        const cible = qualifier(mv, def.target).split(':');
        const mc = v.examinable(cible[0]);
        const entiteCible = mc?.domain?.entities?.[cible[1]];
        if (mc && entiteCible && !entiteCible.key) {
          v.erreur('reprise-membre-inconnu', fichier, chemin, `« ${nom} » mène à « ${def.target} », qui n'a pas de clé métier : le fichier ne peut pas désigner ses enregistrements`);
          return null;
        }
      }
      return membre;
    };

    // ---- colonnes
    for (const [entete, c] of Object.entries(r.columns ?? {})) {
      const chemin = `${base}/columns/${entete.replaceAll('~', '~0').replaceAll('/', '~1')}`;
      const membre = controlerMembre(c.member, `${chemin}/member`);
      if (repris.has(c.member)) {
        v.erreur('reprise-colonne-en-double', fichier, `${chemin}/member`, `« ${c.member} » est déjà rempli par la colonne « ${repris.get(c.member).colonne} »`);
      } else repris.set(c.member, { chemin: `${chemin}/member`, colonne: entete });
      if (!membre) continue;
      const { def, relation } = membre;
      const type = relation ? (VERS_UN.has(def.kind) ? 'versUn' : 'versPlusieurs') : def.type;
      const incompatible = (option, attendu) => v.erreur('reprise-format', fichier, `${chemin}/${option}`, `« ${option} » ne s'applique qu'à ${attendu} ; « ${c.member} » n'en est pas un`);
      if (c.dateFormat !== undefined && !DATES.has(type)) incompatible('dateFormat', 'une date ou une date et heure');
      if (c.decimal !== undefined && !(type === 'decimal' || type === 'amount')) incompatible('decimal', 'un nombre décimal ou un montant');
      if (c.thousands !== undefined && !NOMBRES.has(type)) incompatible('thousands', 'un nombre');
      if ((c.true !== undefined || c.false !== undefined) && type !== 'boolean') incompatible(c.true !== undefined ? 'true' : 'false', 'un booléen');
      if (c.values !== undefined && type !== 'enum') incompatible('values', 'une énumération');
      if (c.split !== undefined && type !== 'versPlusieurs') incompatible('split', 'une relation vers plusieurs');
      if (c.decimal !== undefined && c.decimal === (c.thousands ?? '')) v.erreur('reprise-format', fichier, `${chemin}/decimal`, 'le séparateur décimal et le séparateur de milliers doivent différer');
      const separateur = r.source?.separator ?? ',';
      for (const option of ['decimal', 'thousands']) {
        if (c[option] && c[option] === separateur) v.erreur('reprise-format', fichier, `${chemin}/${option}`, `« ${option} » ne peut pas être le séparateur des cellules du fichier`);
      }
      if (c.split !== undefined && c.split === separateur) v.erreur('reprise-format', fichier, `${chemin}/split`, '« split » ne peut pas être le séparateur des cellules du fichier');
      if (c.true && c.false && c.true.some((x) => c.false.includes(x))) v.erreur('reprise-format', fichier, `${chemin}/false`, 'un même texte ne peut valoir à la fois vrai et faux');
      if (c.values && type === 'enum') {
        const codes = codesDe(mv, def.enum);
        for (const [texte, code] of Object.entries(c.values)) {
          if (codes && !codes.includes(code)) v.erreur('reprise-format', fichier, `${chemin}/values/${texte.replaceAll('~', '~0').replaceAll('/', '~1')}`, `« ${code} » n'est pas une valeur de « ${def.enum} »`);
        }
      }
    }

    // ---- constantes
    for (const [nom, valeur] of Object.entries(r.constants ?? {})) {
      const chemin = `${base}/constants/${nom}`;
      const membre = controlerMembre(nom, chemin);
      if (repris.has(nom)) v.erreur('reprise-colonne-en-double', fichier, chemin, `« ${nom} » est déjà rempli par la colonne « ${repris.get(nom).colonne} »`);
      else repris.set(nom, { chemin, colonne: null });
      if (!membre) continue;
      const { def, relation } = membre;
      if (relation && !VERS_UN.has(def.kind)) v.erreur('reprise-format', fichier, chemin, `« ${nom} » mène à plusieurs enregistrements : une valeur fixe ne désigne qu'une cible`);
      if (!relation && def.type === 'enum') {
        const codes = codesDe(mv, def.enum);
        if (codes && !codes.includes(valeur)) v.erreur('reprise-format', fichier, chemin, `« ${valeur} » n'est pas une valeur de « ${def.enum} »`);
      }
    }

    // ---- identité
    const match = r.match ?? (entite.key ? [entite.key] : null);
    if (!match) {
      v.erreur('reprise-sans-identite', fichier, base, `« ${nomEntite} » n'a pas de clé métier : déclarez match (un attribut unique ou les champs d'une contrainte unique)`);
    } else if (r.match) {
      const ok = match.length === 1
        ? (match[0] === entite.key || entite.attributes?.[match[0]]?.unique === true)
        : (entite.constraints ?? []).some((c) => c.rule === 'unique' && Array.isArray(c.fields) && c.fields.length === match.length && match.every((x) => c.fields.includes(x)));
      if (!ok) {
        v.erreur('reprise-sans-identite', fichier, `${base}/match`, match.length === 1
          ? `« ${match[0]} » n'est ni la clé métier ni un attribut unique de « ${nomEntite} »`
          : `[${match.join(', ')}] ne sont pas exactement les champs d'une contrainte unique de « ${nomEntite} »`);
      }
    }
    for (const [i, nom] of (match ?? []).entries()) {
      if (!repris.has(nom)) v.erreur('reprise-sans-identite', fichier, r.match ? `${base}/match/${i}` : base, `l'identité « ${nom} » doit être reprise en colonne ou en constante`);
    }

    // ---- obligatoires
    const sequences = new Set(Object.entries(entite.attributes ?? {}).filter(([, a]) => a.sequence).map(([n]) => n));
    const membres = [...Object.entries(entite.attributes ?? {}), ...Object.entries(entite.relations ?? {})];
    for (const [nom, def] of membres) {
      if (def.required !== true || repris.has(nom) || def.computed !== undefined || sequences.has(nom) || champsEtat.has(nom)) continue;
      if (def.default !== undefined && !estObjet(def.default)) continue;
      v.erreur('reprise-obligatoire-absent', fichier, `${base}/columns`, `« ${nom} » est obligatoire : reprenez-le en colonne ou en constante`);
    }

    // ---- états
    const etatsRepris = [...repris.keys()].filter((n) => champsEtat.has(n));
    for (const nom of etatsRepris) {
      if (!r.states?.[nom]) v.erreur('reprise-etats', fichier, repris.get(nom).chemin, `« ${nom} » est l'état d'un cycle de vie : déclarez les états admis dans states`);
    }
    for (const [nom, etats] of Object.entries(r.states ?? {})) {
      const chemin = `${base}/states/${nom}`;
      if (!champsEtat.has(nom)) { v.erreur('reprise-etats', fichier, chemin, `« ${nom} » n'est pas l'état d'un cycle de vie de « ${nomEntite} »`); continue; }
      if (!repris.has(nom)) { v.erreur('reprise-etats', fichier, chemin, `« ${nom} » n'est repris ni en colonne ni en constante`); continue; }
      const codes = codesDe(mv, entite.attributes?.[nom]?.enum);
      const attente = new Set(cycles.filter((c) => c.stateField === nom).flatMap((c) => [...c.attente]));
      for (const [i, etat] of etats.entries()) {
        if (codes && !codes.includes(etat)) v.erreur('reprise-etats', fichier, `${chemin}/${i}`, `« ${etat} » n'est pas un état de « ${nom} »`);
        else if (attente.has(etat) && !r.openCircuits) {
          v.erreur('reprise-etat-d-attente', fichier, `${chemin}/${i}`, `« ${etat} » attend une approbation : déclarez openCircuits (auteur d'origine) ou ne l'admettez pas`);
        }
      }
    }
    if (r.openCircuits) {
      const user = v.app.auth?.user?.entity;
      const auteur = membreDe(entite, r.openCircuits.author);
      const cible = auteur?.relation ? qualifier(mv, auteur.def.target) : null;
      if (!auteur?.relation || !VERS_UN.has(auteur.def.kind) || !repris.has(r.openCircuits.author) || (user && cible !== user)) {
        v.erreur('reprise-auteur', fichier, `${base}/openCircuits/author`, `« ${r.openCircuits.author} » doit être une relation reprise vers l'entité des utilisateurs${user ? ` (« ${user} »)` : ''}`);
      }
    }

    // ---- exemptions
    if (r.exempt) {
      if (!visee.locale) {
        v.erreur('reprise-exemption', fichier, `${base}/exempt`, `« ${r.entity} » appartient à « ${mv.nom} » : aucune règle du module fournisseur ne s'exempte`);
      } else {
        for (const [i, nom] of (r.exempt.notInPast ?? []).entries()) {
          const a = entite.attributes?.[nom];
          if (!a?.notInPast || !repris.has(nom)) {
            v.erreur('reprise-exemption', fichier, `${base}/exempt/notInPast/${i}`, `« ${nom} » doit être un attribut repris qui porte notInPast`);
          }
        }
        const regles = reglesDeValidation(mv);
        for (const [i, nom] of (r.exempt.rules ?? []).entries()) {
          if (regles.get(nom)?.entity !== nomEntite) v.erreur('reprise-exemption', fichier, `${base}/exempt/rules/${i}`, `« ${nom} » n'est pas une règle validation de « ${nomEntite} »`);
        }
      }
    }

    // ---- cloisonnement
    const cloisonnement = cloisonnees.get(`${mv.nom}:${nomEntite}`);
    if (cloisonnement?.chemin) {
      const premier = cloisonnement.chemin.split('.')[0];
      if (!repris.has(premier)) {
        v.erreur('reprise-sans-structure', fichier, base, `« ${nomEntite} » est cloisonnée par « ${cloisonnement.chemin} » : reprenez « ${premier} » en colonne ou en constante (la structure n'est jamais prise de l'opérateur)`);
      }
    } else if (r.unscoped) {
      v.avertissement('reprise-option-sans-effet', fichier, `${base}/unscoped`, `« ${nomEntite} » n'est pas cloisonnée : unscoped n'a pas d'effet`);
    }

    // ---- options exceptionnelles
    if (r.correctClosed) {
      if (r.onExisting !== 'update') v.erreur('reprise-correction', fichier, `${base}/correctClosed`, 'correctClosed demande onExisting « update »');
      else if (!cycles.length) v.avertissement('reprise-option-sans-effet', fichier, `${base}/correctClosed`, `« ${nomEntite} » n'a pas de cycle de vie : correctClosed n'a pas d'effet`);
    }

    // ---- droits sur l'entité et ses membres
    const rolesDuModule = Object.entries(mv.roles?.roles ?? {});
    let ecrivain = false;
    for (const [nomRole, role] of rolesDuModule) {
      const d = droitsSur(role, nomEntite);
      if (!d || d.acces !== 'write') continue;
      if (!role.for && sansPortee(role) && d.filter === undefined && d.create) ecrivain = true;
      for (const [membre, { chemin }] of repris) {
        if (champsEtat.has(membre) || membreDe(entite, membre)?.def.readOnly === true) continue;
        const acces = d.attributs[membre];
        if (acces !== undefined && acces !== 'write') {
          v.erreur('reprise-membre-masque', fichier, chemin, `le rôle « ${nomRole} » de « ${mv.nom} », qui écrit « ${nomEntite} », n'a « ${membre} » qu'en ${acces === 'read' ? 'lecture' : 'aucun accès'} : il ne se reprend pas`);
        }
      }
    }
    if (!ecrivain) {
      v.avertissement('reprise-sans-droit', fichier, base, `aucun rôle de « ${mv.nom} » sans for, de portée all et sans filter n'a write sur « ${nomEntite} » : la reprise ne pourra être appliquée par personne`);
    }
  }

  // ---- rubrique imports des rôles du module
  for (const [nomRole, role] of Object.entries(m.roles?.roles ?? {})) {
    if (!role.imports) continue;
    const chemin = `/roles/${nomRole}/imports`;
    if (role.for) v.erreur('reprise-role-restreint', m.fichiers.roles, chemin, `« ${nomRole} » est réservé à une structure (for) : une reprise ne se confie qu'à un rôle transverse`);
    if (!sansPortee(role)) v.erreur('reprise-role-restreint', m.fichiers.roles, chemin, `« ${nomRole} » porte une portée autre que all : une reprise écrit hors de toute portée restreinte`);
    for (const [i, nom] of role.imports.entries()) {
      const r = reprises[nom];
      if (!r) { v.erreur('reprise-inconnue', m.fichiers.roles, `${chemin}/${i}`, `« ${nom} » n'est pas une reprise de « ${m.nom} » (imports.json)`); continue; }
      if (!r.entity.includes(':') && droitsSur(role, r.entity)?.filter !== undefined) {
        v.erreur('reprise-role-restreint', m.fichiers.roles, `${chemin}/${i}`, `« ${nomRole} » filtre « ${r.entity} » : l'issue d'une ligne lui révélerait des enregistrements qu'il ne voit pas`);
      }
    }
  }
}

/**
 * Étapes import d'un scénario (docs/scenarios.md, « Reprise de données ») : la reprise citée existe (reprise-inconnue)
 * et le fichier d'import d'essai est rangé dans le dossier imports/ de son module (ressource-introuvable) ; le fichier
 * cité n'est plus orphelin.
 */
export function verifierEtapesDeReprise(v, m, scenario, fichier, base) {
  scenario.steps.forEach((etape, j) => {
    if (typeof etape.import !== 'string') return;
    const chemin = [...base, 'steps', j];
    const [nomModule, nom] = etape.import.includes(':') ? etape.import.split(':') : [m.nom, etape.import];
    const mr = v.projet.modules?.get(nomModule);
    if (!mr || mr.origine !== 'local' || !mr.imports?.imports?.[nom]) {
      v.erreur('reprise-inconnue', fichier, pointeur(...chemin, 'import'), `« ${etape.import} » n'est pas une reprise d'un module local du projet (imports.json)`);
      return;
    }
    if (typeof etape.file !== 'string') return;
    const rel = `modules/${nomModule}/imports/${etape.file}`;
    citerRessource(v, rel);
    if (!v.projet.ressources?.get(rel)) v.erreur('ressource-introuvable', fichier, pointeur(...chemin, 'file'), `le fichier d'import d'essai « ${rel} » n'existe pas dans le projet`);
  });
}
