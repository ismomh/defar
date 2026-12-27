// Un scénario lu en phrases (docs/conception-ecrans-scenarios.md, sections 6 et 7) : situation de départ, étapes, ce
// qu'on en attend, puis ce qu'un passage a obtenu. Tout se tire des libellés du modèle et du jeu d'essai, jamais d'un
// texte rédigé ; un élément que le modèle ne connaît plus garde son nom. Aucune phrase ne remplace le scénario : elle
// le montre, et le fichier garde ce que l'analyste ou l'assistant y a écrit.
import { guillemets as g, libelles } from '../lieux.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { entitesDesEtapes, resoudre } from '../references.js';
import { libelleParDefaut } from '../resolution.js';
import { enregistrementsDe } from './fiche-application.js';

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const estRef = (v) => estObjet(v) && typeof v.ref === 'string' && Object.keys(v).length === 1;
const enListe = (l) => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`);
const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
const deuxPoints = (t) => (t ? ` : ${t}` : '');

/** Nom donné à un enregistrement dans un scénario, tel qu'on le lit : « la-demande » → “la demande”. */
export const nomLisible = (nom) => `“${String(nom).replace(/-/g, ' ')}”`;

/** Gestes que le studio sait écrire (section 6.2) ; les autres se lisent et se suppriment. */
export const GESTES_ECRITS = ['transition', 'create', 'update', 'delete', 'read', 'list', 'wait'];
const GESTES = [...GESTES_ECRITS, 'aggregate', 'calendar', 'export', 'validate', 'setting', 'import', 'replace', 'emit'];
/** Constats que le studio sait écrire (section 6.3). */
export const ATTENTES_ECRITES = ['values', 'refused', 'awaiting', 'count', 'notified', 'can', 'cannot'];

export const gesteDe = (etape) => (etape?.create !== undefined ? 'create' : GESTES.find((c) => etape?.[c] !== undefined) ?? null);

/** « P3D » → « 3 jours » ; « PT1H30M » → « 1 heure et 30 minutes ». */
export function dureeLisible(duree) {
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(duree));
  if (!m) return String(duree);
  const unites = [['an'], ['mois', 'mois'], ['semaine'], ['jour'], ['heure'], ['minute'], ['seconde']];
  return enListe(m.slice(1).flatMap((n, i) => (n ? [pluriel(Number(n), ...unites[i])] : []))) || 'aucune durée';
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
export const dateLisible = (v) => { const m = DATE.exec(String(v)); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` à ${m[4]}` : ''}` : String(v); };

/** Nombre en français : virgule, et milliers séparés à partir de 10 000 (en dessous, ce peut être une année). */
function nombreLisible(v) {
  const [entier, decimales] = String(v).split('.');
  return (Math.abs(v) < 10000 ? entier : entier.replace(/\B(?=(\d{3})+$)/g, '\u00a0')) + (decimales ? `,${decimales}` : '');
}

/** Raisons d'un refus, en clair (section 6.3). Le nom d'une règle est traité à part. */
const REFUS = {
  'transition-forbidden': 'ne peut pas déclencher cette action', forbidden: 'n\'a pas ce droit', 'not-found': 'ne voit pas cet enregistrement',
  'transition-not-available': 'l\'état ne le permet pas', 'not-editable': 'l\'état ne permet pas de modifier', required: 'un champ obligatoire est vide', requiredIf: 'un champ devenu obligatoire est vide',
  'attribute-not-writable': 'un champ ne lui est pas ouvert à la saisie', unique: 'cette valeur existe déjà', 'in-use': 'l\'enregistrement est encore utilisé ailleurs', reference: 'l\'élément désigné n\'existe pas',
  min: 'une valeur est trop petite', max: 'une valeur est trop grande', minLength: 'un texte est trop court', maxLength: 'un texte est trop long', maxItems: 'une liste a trop de lignes', pattern: 'un texte n\'a pas la forme demandée', format: 'une valeur n\'a pas la forme demandée',
  after: 'une date vient trop tôt par rapport à une autre', before: 'une date vient trop tard par rapport à une autre', notInPast: 'une date est passée', between: 'une valeur est hors des limites', greaterThan: 'une valeur est trop petite par rapport à une autre',
  expr: 'un contrôle de l\'objet n\'est pas respecté', rule: 'une règle n\'est pas respectée', cycle: 'l\'enregistrement dépendrait de lui-même', range: 'la valeur est hors des bornes', conflict: 'quelqu\'un d\'autre l\'a modifié entre-temps',
  self: 'une personne ne se remplace pas elle-même', noEffect: 'le remplaçant n\'est admis par aucun circuit',
  'import-closed': 'la fenêtre de reprise est fermée', 'import-has-rejections': 'le fichier a des lignes refusées',
};
/** Raisons proposées à la saisie : { valeur, libelle }, dans l'ordre de la section 6.3. */
export const RAISONS_DE_REFUS = ['transition-forbidden', 'forbidden', 'not-found', 'transition-not-available', 'not-editable', 'required', 'requiredIf'].map((valeur) => ({ valeur, libelle: REFUS[valeur] }));

/** Libellés dont une phrase a besoin, lus une fois pour tout le scénario. */
export function lexiqueDuScenario(espace, module) {
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  const essai = lire('trial.json') ?? {};
  const user = lire('app.json')?.auth?.user ?? {};
  // « Awa Diop, agent du service des études » se lit « Awa Diop », sauf si deux personnes portent ce nom.
  const court = (l) => String(l).split(',')[0].trim();
  const nomsCourts = Object.values(essai.personas ?? {}).map((p) => court(p?.label ?? ''));
  const persona = (id) => { const l = essai.personas?.[id]?.label; return !l ? id : nomsCourts.filter((n) => n === court(l)).length > 1 ? l : court(l); };
  const definition = ({ module: m, nom }) => lire(`modules/${m}/domain.json`)?.entities?.[nom];
  const lignes = new Map();
  const enregistrements = (e) => {
    const cle = `${e.module}:${e.nom}`;
    if (!lignes.has(cle)) lignes.set(cle, enregistrementsDe(espace, e.module, e.nom).map((x) => x.valeurs));
    return lignes.get(cle);
  };
  /** Enregistrement désigné par sa clé métier : ce qui le nomme à l'écran, avec sa clé si elle dit autre chose. */
  const parCle = (e, valeur) => {
    const def = definition(e);
    const nom = def?.display;
    const trouve = def?.key ? enregistrements(e).find((x) => String(x[def.key]) === String(valeur)) : null;
    const texte = nom ? trouve?.[nom] : null;
    return texte !== undefined && texte !== null ? dateLisible(texte) : dateLisible(valeur);
  };
  /** Membre au bout d'un chemin (« salle.capacite ») : { def, module } ou null. */
  const membre = (e, chemin) => {
    let courant = e;
    let trouve = null;
    for (const p of String(chemin).split('.')) {
      const def = courant ? definition(courant) : null;
      trouve = def?.attributes?.[p] ?? def?.relations?.[p] ?? null;
      if (!trouve) return null;
      trouve = { def: trouve, module: courant.module };
      courant = typeof trouve.def.target === 'string' ? resoudre(trouve.def.target, courant.module) : null;
    }
    return trouve;
  };
  const libelleMembre = (e, chemin) => {
    if (!e || !membre(e, chemin)) return String(chemin);
    let courant = e;
    return String(chemin).split('.').map((p) => {
      const def = definition(courant);
      const d = def?.attributes?.[p] ?? def?.relations?.[p];
      if (typeof d?.target === 'string') courant = resoudre(d.target, courant.module);
      return d?.label ?? libelleParDefaut(p);
    }).join(' › ');
  };
  const valeur = (e, chemin, v) => {
    if (v === null || v === undefined || v === '') return 'vide';
    if (estRef(v)) return nomLisible(v.ref);
    const m = e ? membre(e, chemin) : null;
    if (Array.isArray(v)) {
      if (!v.length) return 'aucun';
      if (v.some((x) => estObjet(x) && !estRef(x))) return pluriel(v.length, 'ligne');
      return enListe(v.map((x) => valeur(e, chemin, x)));
    }
    if (typeof v === 'boolean') return v ? 'oui' : 'non';
    if (m?.def.type === 'enum') return L.codeEnumeration(m.module, m.def.enum, v);
    const cible = m?.def.target ?? (m?.def.type === 'reference' ? m.def.reference : null);
    if (typeof cible === 'string') return parCle(resoudre(cible, m.module), v);
    if (typeof v === 'number') return nombreLisible(v);
    return estObjet(v) ? v.name ?? v.resource ?? JSON.stringify(v) : dateLisible(v);
  };
  /** Transition d'un cycle de vie de l'objet : { sorte, module, fonctionnalite, cycle, nom, label }, ou null. */
  const transitionDe = (e, id) => {
    for (const f of (e && lire(`modules/${e.module}/module.json`)?.features) || []) {
      for (const [fichier, d] of espace.fichiers) {
        if (!fichier.startsWith(`modules/${e.module}/features/${f}/`) || d?.type !== 'workflow' || typeof d.entity !== 'string') continue;
        const x = resoudre(d.entity, e.module);
        const t = x.module === e.module && x.nom === e.nom ? (d.transitions ?? []).find((y) => y?.id === id) : null;
        if (t) return { sorte: 'transition', module: e.module, fonctionnalite: f, cycle: fichier.split('/').at(-1).slice(0, -5), nom: id, label: t.label ?? libelleParDefaut(id) };
      }
    }
    return null;
  };
  const transition = (e, id) => transitionDe(e, id)?.label ?? id;
  const objet = (e) => L.entite(e.module, e.nom);
  /** Enregistrement désigné : le nom donné dans le scénario, ou l'objet et sa clé. */
  const designe = (d) => {
    if (typeof d === 'string') return nomLisible(d);
    if (!estObjet(d)) return 'un enregistrement';
    const e = resoudre(String(d.entity), module);
    return `${objet(e)} ${g(parCle(e, d.key))}`;
  };
  const ecran = (ref) => {
    const { module: m, nom } = resoudre(String(ref), module);
    for (const [f, d] of espace.fichiers) if (f.startsWith(`modules/${m}/features/`) && f.endsWith(`/screens/${nom}.json`)) return typeof d?.title === 'string' ? d.title : nom;
    return nom;
  };
  const composant = (ref, id) => {
    const { module: m, nom } = resoudre(String(ref), module);
    const chercher = (x) => {
      if (Array.isArray(x)) { for (const y of x) { const r = chercher(y); if (r) return r; } return null; }
      if (!estObjet(x)) return null;
      if (x.id === id) return x.title ?? x.label ?? null;
      return chercher(Object.values(x));
    };
    for (const [f, d] of espace.fichiers) if (f.startsWith(`modules/${m}/features/`) && f.endsWith(`/screens/${nom}.json`)) return chercher(d?.content) ?? id;
    return id;
  };
  const regle = (ref) => { const r = resoudre(String(ref), module); const l = L.regle(r.module, r.nom); return l; };
  const notification = (t) => ({ 'approval-requested': 'Décision demandée', 'approval-reminder': 'Rappel de décision' })[t] ?? (() => { const r = resoudre(String(t), module); return L.notification(r.module, r.nom); })();
  return { L, lire, module, persona, definition, membre, libelleMembre, valeur, parCle, transition, transitionDe, objet, designe, ecran, composant, regle, notification, user };
}

/** « Intitulé = Gestion de projet, Du = 11/01/2027 ». */
const valeursEnClair = (x, e, valeurs) => Object.entries(valeurs ?? {}).map(([k, v]) => `${x.libelleMembre(e, k)} = ${x.valeur(e, k, v)}`).join(', ');

const REGLES_DES_ACTIONS = { update: 'modifier', delete: 'supprimer' };
const action = (x, e, quoi) => REGLES_DES_ACTIONS[quoi] ?? g(x.transition(e, quoi));

/** Raison d'un refus, en clair ; une raison hors de la table se lit telle que le moteur la dit. */
export function raisonDuRefus(x, raison) {
  if (raison === true) return 'quelle que soit la raison';
  if (REFUS[raison]) return REFUS[raison];
  const libelle = x.regle(raison);
  return `la règle ${g(libelle)} n'est pas respectée`;
}

/** Ce que fait une étape : { qui, texte }, « essaie de … » quand un refus est attendu. */
function phraseDuGeste(x, etape, e) {
  const refuse = Boolean(etape.expect?.refused);
  const verbe = (present, infinitif) => (refuse ? (/^[aeiouhéè]/i.test(infinitif) ? `essaie d'${infinitif}` : `essaie de ${infinitif}`) : present);
  const avec = (mot = 'avec') => { const v = valeursEnClair(x, e, etape.with); return v ? `, ${mot} ${v}` : ''; };
  const filtre = (d) => [d.filter && `filtre ${g(x.regle(d.filter))}`, d.search && `recherche ${g(d.search)}`].filter(Boolean).map((t) => `, ${t}`).join('');
  switch (gesteDe(etape)) {
    case 'create': return `${verbe('crée', 'créer')} ${g(x.objet(e))}${deuxPoints(valeursEnClair(x, e, etape.with))}${etape.transition ? `, puis ${verbe('déclenche', 'déclencher')} ${g(x.transition(e, etape.transition))}` : ''}`;
    case 'transition': return `${verbe('déclenche', 'déclencher')} ${g(x.transition(e, etape.transition))} sur ${x.designe(etape.on)}${avec()}`;
    case 'update': return `${verbe('modifie', 'modifier')} ${x.designe(etape.update)}${deuxPoints(valeursEnClair(x, e, etape.with))}`;
    case 'delete': return `${verbe('supprime', 'supprimer')} ${x.designe(etape.delete)}`;
    case 'read': return `${verbe('ouvre', 'ouvrir')} ${x.designe(etape.read)}`;
    case 'list': return `${verbe('consulte', 'consulter')} la liste ${etape.screen ? `de l'écran ${g(x.ecran(etape.screen))}` : `des enregistrements ${g(x.objet(e))}`}${filtre(etape)}`;
    case 'wait': return `Le temps passe : ${dureeLisible(etape.wait)}`;
    case 'aggregate': return etape.aggregate.screen ? `${verbe('consulte', 'consulter')} l'indicateur ${g(x.composant(etape.aggregate.screen, etape.aggregate.component))} de l'écran ${g(x.ecran(etape.aggregate.screen))}` : `${verbe('consulte', 'consulter')} un indicateur sur ${g(x.objet(resoudre(String(etape.aggregate.entity), x.module)))}`;
    case 'calendar': return `${verbe('consulte', 'consulter')} le calendrier de l'écran ${g(x.ecran(etape.calendar.screen))}, du ${String(etape.calendar.period).split('/').map(dateLisible).join(' au ')}`;
    case 'export': return `${verbe('exporte', 'exporter')} ${etape.export.table ? `le tableau ${g(x.composant(etape.export.screen, etape.export.table))}` : 'le tableau'} de l'écran ${g(x.ecran(etape.export.screen))}${filtre(etape.export)}`;
    case 'validate': return `vérifie l'étape ${etape.validate.step} de l'écran ${g(x.ecran(etape.validate.screen))}, sans enregistrer${deuxPoints(valeursEnClair(x, e, etape.with))}`;
    case 'setting': { const r = resoudre(etape.setting, x.module); const p = x.lire(`modules/${r.module}/settings.json`)?.settings?.[r.nom]; return `${verbe('règle', 'régler')} le paramètre ${g(x.L.parametre(r.module, r.nom))} à ${p?.enum ? x.L.codeEnumeration(r.module, p.enum, etape.value) : x.valeur(null, '', etape.value)}`; }
    case 'import': { const r = resoudre(etape.import, x.module); return `${etape.apply ? verbe('contrôle puis applique', 'appliquer') : verbe('contrôle', 'contrôler')} la reprise ${g(x.lire(`modules/${r.module}/imports.json`)?.imports?.[r.nom]?.label ?? r.nom)} avec le fichier ${g(etape.file)}`; }
    case 'replace': { const r = etape.replace; const pour = r.for ? ` de ${x.persona(r.for)}` : ''; return r.stop ? `${verbe('met fin', 'mettre fin')} au remplacement${pour} par ${x.persona(r.by)}` : `${verbe('nomme', 'nommer')} ${x.persona(r.by)} remplaçant${pour}, du ${dateLisible(r.from)} au ${dateLisible(r.to)}`; }
    case 'emit': { const r = resoudre(etape.emit, x.module); return `L'événement ${g(x.L.evenement(r.module, r.nom))} arrive de l'extérieur${etape.on ? `, à propos de ${x.designe(etape.on)}` : ''}${etape.with ? deuxPoints(Object.entries(etape.with).map(([k, v]) => `${k} = ${x.valeur(null, '', v)}`).join(', ')) : ''}`; }
    default: return 'fait un geste que cette version ne connaît pas';
  }
}

const personnes = (x, liste) => (liste.length ? `${enListe(liste.map(x.persona))}, et personne d'autre` : 'personne');
const avis = (x, liste) => (liste.length ? `${enListe(liste.map((n) => `${g(x.notification(n.template))} à ${x.persona(n.to)}`))}, et personne d'autre` : 'personne');
const ISSUES_D_APPEL = { succeeded: 'réussi', retrying: 'à reprendre', failed: 'en échec' };
/** Libellé d'un rôle de module cité « module:rôle », le nom faute de libellé. */
function roleLu(x, ref) {
  const [module, nom] = ref.split(':');
  return `« ${x.lire(`modules/${module}/roles.json`)?.roles?.[nom]?.label ?? nom} »`;
}

const MODIFICATIONS = { created: 'création', updated: 'modification', deleted: 'suppression' };
const ACTES = { created: 'créé', transition: 'action', step: 'décision', closed: 'circuit clos', import: 'repris' };

/** Phrase d'une attente (une clé de `expect`), et celle de chaque valeur attendue à part. */
function phrasesDesAttentes(x, etape, e) {
  const a = etape.expect ?? {};
  const qui = etape.as ? x.persona(etape.as) : 'La personne';
  const sortie = [];
  const dire = (cle, phrase, extra = {}) => sortie.push({ cle, ...extra, phrase });
  const evenement = (n) => { const r = resoudre(String(n), x.module); return g(x.L.evenement(r.module, r.nom)); };
  for (const [membre, v] of Object.entries(a.values ?? {})) dire('values', `${x.libelleMembre(e, membre)} : ${x.valeur(e, membre, v)}`, { membre });
  if (a.refused) dire('refused', `refusé : ${raisonDuRefus(x, a.refused)}`);
  if (a.awaiting) dire('awaiting', `décision attendue de : ${personnes(x, a.awaiting)}`);
  if (a.count !== undefined) dire('count', `${pluriel(a.count, etape.export ? 'ligne' : 'élément')} dans ${etape.export ? 'le fichier' : 'la liste'}`);
  if (a.contains) dire('contains', `la liste contient ${enListe(a.contains.map(x.designe))}`);
  if (a.excludes) dire('excludes', `la liste ne contient pas ${enListe(a.excludes.map(x.designe))}`);
  if (a.notified) dire('notified', `avis envoyé : ${avis(x, a.notified)}`);
  if (a.emailed) dire('emailed', `courriel envoyé : ${avis(x, a.emailed)}`);
  if (a.can?.length) dire('can', `${qui} peut ${enListe(a.can.map((q) => action(x, e, q)))}`);
  if (a.cannot?.length) dire('cannot', `${qui} ne peut ${a.cannot.length > 1 ? 'ni ' : 'pas '}${a.cannot.map((q) => action(x, e, q)).join(' ni ')}`);
  if (a.hidden?.length) dire('hidden', `${qui} ne voit pas ${enListe(a.hidden.map((m) => g(x.libelleMembre(e, m))))}`);
  if (a.emitted) dire('emitted', a.emitted.length ? `événement émis : ${enListe(a.emitted.map(evenement))}, et aucun autre` : 'aucun événement émis');
  if (a.called) dire('called', a.called.length ? `appel sortant : ${enListe(a.called.map((c) => [c.service ?? 'service', c.operation, c.timeout ? 'sans réponse' : c.status && `réponse ${c.status}`, ISSUES_D_APPEL[c.outcome]].filter(Boolean).join(', ')))}` : 'aucun appel sortant');
  if (a.history) {
    const entrees = Array.isArray(a.history) ? a.history : a.history.last ?? [];
    dire('history', `historique${Array.isArray(a.history) ? '' : ', en dernier'} : ${enListe(entrees.map((h) => [h.transition ? g(h.transitionLabel ?? x.transition(e, h.transition)) : h.stepLabel ? `décision ${g(h.stepLabel)}` : ACTES[h.kind] ?? h.kind, h.by?.persona ? `par ${x.persona(h.by.persona)}` : h.by?.system ? 'par le système' : '', h.onBehalfOf?.persona ? `en remplacement de ${x.persona(h.onBehalfOf.persona)}` : '', h.roles?.length ? `en qualité de ${enListe(h.roles.map((r) => roleLu(x, r)))}` : ''].filter(Boolean).join(' '))) || 'aucun acte'}`);
  }
  if (a.changes) {
    const entrees = Array.isArray(a.changes) ? a.changes : a.changes.last ?? [];
    const lue = (c) => {
      const r = c.entity ? resoudre(c.entity, e?.module ?? x.module) : null;
      const f = r ? { module: r.module, nom: r.nom } : e;
      const valeurs = Object.entries(c.values ?? {}).map(([k, v]) => `${x.libelleMembre(f, k)} ${v.concealed ? 'changé, valeur non gardée' : [Object.hasOwn(v, 'before') && `de ${x.valeur(f, k, v.before)}`, Object.hasOwn(v, 'after') && `à ${x.valeur(f, k, v.after)}`].filter(Boolean).join(' ')}`);
      return [MODIFICATIONS[c.kind], r && `(${x.L.entite(r.module, r.nom)})`, valeurs.length && `: ${valeurs.join(', ')}`, c.by?.persona ? `par ${x.persona(c.by.persona)}` : c.by?.system ? 'par le système' : '', c.roles?.length ? `en qualité de ${enListe(c.roles.map((y) => roleLu(x, y)))}` : ''].filter(Boolean).join(' ');
    };
    dire('changes', `modifications${Array.isArray(a.changes) ? '' : ', en dernier'} : ${enListe(entrees.map(lue)) || 'aucune'}`);
  }
  if (a.document) {
    const r = resoudre(String(a.document.name), e?.module ?? x.module);
    dire('document', `le document ${g(x.lire(`modules/${r.module}/documents.json`)?.documents?.[r.nom]?.label ?? r.nom)} ${a.document.produced ? 'est produit' : 'à la demande'}, ${pluriel(Object.keys(a.document.fields ?? {}).length, 'champ vérifié', 'champs vérifiés')}`);
  }
  if (a.import) {
    const comptes = [['created', 'à créer'], ['updated', 'à modifier'], ['unchanged', 'inchangée'], ['rejected', 'refusée'], ['warnings', 'avec avertissement']].flatMap(([k, t]) => (a.import[k] !== undefined ? [`${pluriel(a.import[k], 'ligne')} ${t}${a.import[k] > 1 && t.endsWith('ée') ? 's' : ''}`] : []));
    dire('import', `reprise : ${enListe([...comptes, ...(a.import.errors?.length ? [`erreurs aux lignes ${enListe(a.import.errors.map((y) => String(y.line)))}`] : [])]) || 'contrôlée'}`);
  }
  if (a.columns) dire('columns', `colonnes du fichier : ${a.columns.join(', ')}`);
  if (a.lines) dire('lines', `le fichier contient ${pluriel(a.lines.length, 'ligne')} : ${a.lines.map((l) => Object.entries(l).map(([k, v]) => `${k} = ${x.valeur(null, '', v)}`).join(', ')).join(' ; ')}`);
  if (a.lanes) dire('lanes', `lignes du planning : ${a.lanes.map((v) => (v === null ? 'Non renseigné' : x.valeur(null, '', v))).join(', ')}`);
  if (a.errors) dire('errors', a.errors.length ? `erreurs : ${enListe(a.errors.map((y) => [y.path && g(x.libelleMembre(e, y.path)), REFUS[y.code] ?? y.code ?? (y.rule && raisonDuRefus(x, y.rule))].filter(Boolean).join(', ')))}` : 'aucune erreur');
  if (a.rows) dire('rows', a.rows.length ? `${pluriel(a.rows.length, 'rangée')} : ${a.rows.map((r) => Object.values(r).map((v) => x.valeur(null, '', v)).join(', ')).join(' ; ')}` : 'aucune rangée');
  if (a.total !== undefined) dire('total', `${pluriel(a.total, 'groupe')} en tout`);
  if (a.truncated !== undefined) dire('truncated', a.truncated ? 'la suite est coupée' : 'rien n\'est coupé');
  return sortie;
}

/** Situation de départ, en phrases (section 6.1) : elle se lit, sans se modifier dans cette version. */
function phrasesDuDepart(x, s) {
  const sortie = [];
  if (s.at) sortie.push(`Le scénario commence le ${dateLisible(s.at)}.`);
  for (const jeu of s.given ?? []) {
    const e = resoudre(String(jeu.entity), x.module);
    for (const l of jeu.rows ?? []) {
      const { _ref, ...valeurs } = l;
      sortie.push(`Il existe déjà ${g(x.objet(e))}${_ref ? ` ${nomLisible(_ref)}` : ''}${deuxPoints(valeursEnClair(x, e, valeurs))}.`);
    }
  }
  for (const [nom, v] of Object.entries(s.settings ?? {})) { const r = resoudre(nom, x.module); sortie.push(`Le paramètre ${g(x.L.parametre(r.module, r.nom))} vaut ${x.valeur(null, '', v)}.`); }
  const reponse = (r) => (r?.timeout ? 'ne répond pas' : `répond ${r?.status ?? 200}`);
  for (const [service, operations] of Object.entries(s.services ?? {})) for (const [op, r] of Object.entries(operations)) sortie.push(`Le service extérieur ${g(service)} (${op}) ${[].concat(r).map(reponse).join(', puis ')}.`);
  if (s.importClosed) sortie.push('La fenêtre de reprise des données est fermée.');
  return sortie;
}

/**
 * Scénario en phrases : { depart: [phrase], etapes: [{ geste, qui, texte, nom?, libelle?, vise?, lecture?, attentes:
 * [{ cle, membre?, phrase, lecture? }] }] }. `lecture` : le studio ne sait pas encore modifier ce geste, ou cette
 * attente ; il le garde tel quel. `vise` : l'élément du modèle dont parle l'étape.
 */
export function phrasesDuScenario(espace, module, scenario) {
  const x = lexiqueDuScenario(espace, module);
  const entites = entitesDesEtapes(espace, scenario, module);
  const etapes = (scenario.steps ?? []).map((etape, i) => {
    const geste = gesteDe(etape);
    const e = entites[i];
    const vise = (etape.transition ? x.transitionDe(e, etape.transition) : null) ?? (e && !etape.setting ? { sorte: 'entite', module: e.module, nom: e.nom, label: x.objet(e) } : null);
    const attentes = phrasesDesAttentes(x, etape, e).map((a) => ({ ...a, ...(ATTENTES_ECRITES.includes(a.cle) ? {} : { lecture: true }) }));
    return {
      geste, ...(etape.as ? { qui: x.persona(etape.as) } : {}), texte: phraseDuGeste(x, etape, e), ...(vise ? { vise } : {}), ...(etape.create && etape.name ? { nom: nomLisible(etape.name) } : {}),
      ...(etape.label ? { libelle: etape.label } : {}), ...(GESTES_ECRITS.includes(geste) ? {} : { lecture: true }), attentes,
    };
  });
  return { depart: phrasesDuDepart(x, scenario), etapes };
}

/** Ce qu'a dit le moteur, à la place de l'attente non tenue ; null si l'attente le dit mieux elle-même. */
function obtenuEnClair(x, e, a, refus) {
  if (a.cle === 'refused') return refus ? `refusé : ${refus.message}` : 'accepté';
  if (a.obtenu === undefined) return null;
  if (a.cle === 'values') return x.valeur(e, a.membre, a.obtenu);
  if (a.cle === 'awaiting') return a.obtenu.length ? enListe(a.obtenu.map(x.persona)) : 'personne';
  if (['notified', 'emailed'].includes(a.cle)) return a.obtenu.length ? enListe(a.obtenu.map((n) => `${g(x.notification(n.template))} à ${x.persona(n.to)}`)) : 'personne';
  if (a.cle === 'emitted') return a.obtenu.length ? enListe(a.obtenu.map((n) => { const r = resoudre(n, x.module); return g(x.L.evenement(r.module, r.nom)); })) : 'aucun';
  return String(a.obtenu);
}

/**
 * Passage d'un scénario, rangé comme ses phrases : [{ ok, attentes: [{ ok, obtenu? }], refus?, autres?, constats? } |
 * null (étape non jouée)]. `autres` : ce que le moteur signale hors des attentes (réaction ou minuteur en échec).
 * Les constats sont ceux du moteur, dits en phrases : [{ cle, membre?, phrase, attente }], où `attente` est ce que
 * l'analyste ajouterait à l'étape en le cochant ; un constat déjà attendu n'y est pas.
 */
export function phrasesDuPassage(espace, module, scenario, resultat) {
  const x = lexiqueDuScenario(espace, module);
  const entites = entitesDesEtapes(espace, scenario, module);
  return (scenario.steps ?? []).map((etape, i) => {
    const r = resultat?.etapes?.[i];
    if (!r) return null;
    const e = entites[i];
    const attentes = phrasesDesAttentes(x, etape, e).map(({ cle, membre }) => {
      const jugees = r.attentes.filter((a) => (a.cle === cle || (a.cle === 'export' && ['count', 'columns', 'lines'].includes(cle))) && (membre === undefined || a.membre === membre || a.membre === undefined));
      if (!jugees.length || jugees.every((a) => a.ok === null)) return { ok: null };
      const faux = jugees.filter((a) => a.ok === false);
      if (!faux.length) return { ok: jugees.some((a) => a.ok === null) ? null : true };
      const dits = faux.map((a) => (['can', 'cannot'].includes(a.cle) ? `${action(x, e, a.attendu)} ${a.cle === 'can' ? 'n\'est pas permis' : 'est permis'}` : ['contains', 'excludes'].includes(a.cle) ? `${x.designe(a.attendu)} ${a.cle === 'contains' ? 'n\'y est pas' : 'y est'}` : a.cle === 'hidden' ? `${g(x.libelleMembre(e, a.attendu))} est visible` : obtenuEnClair(x, e, a, r.refus) ?? (a.ecarts ?? []).join(' ; ')));
      return { ok: false, obtenu: dits.join(', ') };
    });
    const surprise = r.attentes.find((a) => a.cle === 'refused' && a.ok === false);
    const connus = new Set(r.attentes.flatMap((a) => a.ecarts ?? []));
    const autres = (r.erreurs ?? []).filter((m) => !connus.has(m));
    // Un champ vide nommé par le moteur, sur un enregistrement créé plus haut : la page propose de compléter cette étape.
    const cree = typeof (etape.on ?? etape.update) === 'string' ? (scenario.steps ?? []).findIndex((y, j) => j < i && y.create && y.name === (etape.on ?? etape.update)) : -1;
    const manque = cree >= 0 && surprise && (r.refus?.erreurs ?? []).some((y) => ['required', 'requiredIf'].includes(y.code) && y.membre) ? cree : undefined;
    return {
      ok: r.ok, attentes, ...(manque !== undefined ? { manque } : {}),
      ...(surprise && r.refus && !etape.expect?.refused ? { refus: { message: r.refus.message, details: r.refus.erreurs.map((y) => [y.membre && g(x.libelleMembre(e, y.membre)), y.message].filter(Boolean).join(' : ')).filter(Boolean) } } : {}),
      ...(autres.length ? { autres } : {}),
      ...(r.constats ? { constats: constatsEnClair(x, etape, e, r.constats) } : {}),
    };
  });
}

/**
 * Transitions des cycles de vie et scénarios qui les franchissent : { transitions, franchies(module, scénario) }, une
 * transition se désignant par « module/fonctionnalité/cycle/nom ». Une étape dont on attend le refus ne franchit rien ;
 * une transition que le système fait seul n'est pas dans `transitions`, car aucune étape ne la demande.
 */
export function transitionsDesScenarios(espace) {
  const adresses = new Map();
  const transitions = [];
  for (const [f, d] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/([^/]+)\.json$/.exec(f);
    if (!m || d?.type !== 'workflow' || typeof d.entity !== 'string') continue;
    const [, module, fonctionnalite, cycle] = m;
    const e = resoudre(d.entity, module);
    for (const t of d.transitions ?? []) {
      if (!t?.id) continue;
      const cle = `${module}/${fonctionnalite}/${cycle}/${t.id}`;
      adresses.set(`${e.module}:${e.nom}|${t.id}`, cle);
      if (!t.system) transitions.push({ cle, module, fonctionnalite, cycle, cycleLabel: d.label ?? cycle, nom: t.id, label: t.label ?? libelleParDefaut(t.id) });
    }
  }
  const franchies = (module, scenario) => {
    const entites = entitesDesEtapes(espace, scenario, module);
    return [...new Set((scenario.steps ?? []).flatMap((etape, i) => (etape?.transition && !etape.expect?.refused && entites[i] ? adresses.get(`${entites[i].module}:${entites[i].nom}|${etape.transition}`) ?? [] : [])))];
  };
  return { transitions, franchies };
}

/** Constats d'une étape verte que rien n'attend encore (section 7.2). */
function constatsEnClair(x, etape, e, c) {
  const a = etape.expect ?? {};
  const proposer = {};
  for (const [m, v] of Object.entries(c.values ?? {})) if (!Object.hasOwn(a.values ?? {}, m)) (proposer.values ??= {})[m] = v;
  if (c.awaiting && !a.awaiting) proposer.awaiting = c.awaiting;
  if (c.count !== undefined && a.count === undefined) proposer.count = c.count;
  if (c.notified && !a.notified) proposer.notified = c.notified;
  for (const cle of ['can', 'cannot']) { const reste = (c[cle] ?? []).filter((q) => !(a[cle] ?? []).includes(q)); if (reste.length) proposer[cle] = reste; }
  // Une case par valeur, et par action permise ou non ; une seule pour les décideurs, et une pour les avis.
  return Object.entries(proposer).flatMap(([cle, v]) => {
    const morceaux = cle === 'values' ? Object.entries(v).map(([m, w]) => ({ [m]: w })) : ['can', 'cannot'].includes(cle) ? v.map((q) => [q]) : [v];
    return morceaux.map((w) => { const [p] = phrasesDesAttentes(x, { ...etape, expect: { [cle]: w } }, e); return { ...p, attente: { [cle]: w } }; });
  });
}
