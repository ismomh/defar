// « Pourquoi ? » depuis l'essai (docs/conception-aider-l-analyste.md, section 4). L'analyste touche un champ, un bouton ou
// un refus de l'application essayée ; la réponse est celle du moteur qui vient de décider (mêmes droits, mêmes conditions,
// même enregistrement), suivie de ce qui a été contrôlé et d'un geste. Rien n'est écrit ici : une correction est une
// opération que le studio applique lui-même, recalculée à partir de la question, et prise dans une liste fermée.
import { filtrerContenu } from '../execution/meta.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { adresseDe } from './adresses.js';
import { vocabulaireDeRegle } from './essai-regle.js';
import { expliquerDroit } from './explication.js';
import { ecransDuCycle } from './fiches-saisie.js';
import { direLaPhrase, phraseDeLExpression } from './phrase-condition.js';

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const g = (t) => `« ${t} »`;
const liste = (l, dernier = 'et') => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} ${dernier} ${l.at(-1)}`);
const minuscule = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const phrase = (t) => (/[.!?…]$/.test(t) ? t : `${t}.`);
const de = (nom) => (/^[aeiouyâàéèêëîïôûœh]/i.test(nom) ? `d'${nom}` : `de ${nom}`);
const texteNu = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => typeof x === 'string').join(' ') : '').replace(/<[^>]*>/g, '').trim();
const OPERATIONS = { create: 'Ajouter', save: 'Enregistrer', delete: 'Supprimer' };
const A_PLUSIEURS = new Set(['oneToMany', 'manyToMany']);

export class QuestionInvalide extends Error {}

/** Composants d'un écran, chacun avec ceux qui le contiennent. */
function composantsDe(contenu) {
  const sortie = [];
  const lire = (n, parents) => {
    if (Array.isArray(n)) { for (const x of n) lire(x, parents); return; }
    if (!estObjet(n)) return;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (!estObjet(corps)) { lire(corps, parents); return; }
    const moi = { nom, corps, parents };
    sortie.push(moi);
    lire(corps.content, [...parents, moi]);
    for (const c of Object.values(corps.slots ?? {})) lire(c, [...parents, moi]);
  };
  lire(contenu, []);
  return sortie;
}

/** Valeur d'un champ, comme on la lit sur la fiche. */
function direValeur(modele, m, v) {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return 'vide';
  if (Array.isArray(v)) return `${v.length} ligne${v.length > 1 ? 's' : ''}`;
  if (estObjet(v)) return String(v._display ?? v.name ?? 'rempli');
  if (m.type === 'enum') return modele.enums[m.enum]?.values.find((x) => x.code === v)?.label ?? String(v);
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (typeof v === 'number') return v.toLocaleString('fr-FR').replace(/[  ]/g, ' ');
  if (m.type === 'date' && /^\d{4}-\d\d-\d\d$/.test(v)) return new Date(`${v}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  if (m.type === 'datetime' && !Number.isNaN(Date.parse(v))) return new Date(v).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: modele.app.timeZone ?? 'UTC' });
  return String(v);
}

/** Champs qu'une expression lit sur l'enregistrement. */
function champsLus(expr, sortie = new Set()) {
  if (Array.isArray(expr)) for (const x of expr) champsLus(x, sortie);
  else if (estObjet(expr)) {
    if (expr.var !== undefined) { const c = Array.isArray(expr.var) ? expr.var[0] : expr.var; if (typeof c === 'string' && c) sortie.add(c.split('.')[0]); } else for (const x of Object.values(expr)) champsLus(x, sortie);
  }
  return sortie;
}

/** Ce que l'on sait de l'écran et de la personne au moment de la question. */
function situer({ modele, essai, moteur }, espace, q) {
  const ecran = modele.screens[q.ecran];
  if (!ecran) throw new QuestionInvalide('cet écran n\'existe plus dans le modèle');
  const personas = Object.entries(essai?.personas ?? {});
  const [id, p] = personas.find(([cle, x]) => cle === q.personne || x.login === q.personne) ?? [];
  if (!p) throw new QuestionInvalide('la personne de la question n\'est pas dans les données d\'essai');
  const session = moteur.session(p.login);
  const ref = ecran.entity ?? null;
  const existe = ref && typeof q.enregistrement === 'string' ? moteur.magasin.tous(ref).find((x) => !x._deleted && String(x.id) === q.enregistrement) ?? null : null;
  const locaux = new Set(espace.fichiers.get('app.json')?.modules?.local ?? []);
  const local = (ref1) => locaux.has(String(ref1).split(':')[0]);
  const role = (r) => modele.moduleRoles[r]?.label ?? r;
  return {
    modele, essai, moteur, espace, q, ecran, session, ref, enr: existe, e: ref ? modele.entities[ref] : null,
    personne: id, nom: (p.label ?? id).split(',')[0].trim(), personas, local, role,
    valeurs: estObjet(q.valeurs) ? q.valeurs : {},
    composants: composantsDe(ecran.content),
    lire: lecteurAvecCatalogue(espace),
    adresse: (element) => (locaux.has(element.module) ? adresseDe(element) : null),
    objet: (r) => modele.entities[r]?.label?.singular ?? modele.entities[r]?.name ?? r,
  };
}

const nomCourt = (ref) => String(ref).split(':').pop();
const adresseEcran = (s) => s.adresse({ sorte: 'ecran', module: s.ecran.module, fonctionnalite: nomCourt(s.ecran.feature), nom: s.ecran.id });
const versEcran = (s) => { const a = adresseEcran(s); return a ? { libelle: `Ouvrir l'écran ${g(s.ecran.title)}`, adresse: a } : null; };
const versDroits = (s, role, ref) => { const r = s.modele.moduleRoles[role]; const a = r && s.adresse(s.modele.entities[ref]?.module === r.module ? { sorte: 'acces', module: r.module, role: r.name, nom: s.modele.entities[ref].name } : { sorte: 'role', module: r.module, nom: r.name }); return a ? { libelle: `Ouvrir les droits sur ${g(s.objet(ref))}`, adresse: a } : null; };
const versRegle = (s, ref) => { const r = s.modele.rules[ref]; const a = r?.module && r.feature && s.adresse({ sorte: 'regle', module: r.module, fonctionnalite: nomCourt(r.feature), nom: r.name ?? nomCourt(ref) }); return a ? { libelle: `Ouvrir la règle ${g(r.label ?? r.name)}`, adresse: a } : null; };
const versObjet = (s, ref) => { const e = s.modele.entities[ref]; const a = e && s.adresse({ sorte: 'entite', module: e.module, nom: e.name }); return a ? { libelle: `Ouvrir l'objet ${g(s.objet(ref))}`, adresse: a } : null; };
const versMembre = (s, nom) => { const a = s.adresse({ sorte: 'membre', module: s.e.module, entite: s.e.name, nom }); return a ? { libelle: `Ouvrir le champ ${g(s.e.members[nom].label ?? nom)}`, adresse: a } : null; };

/** Une règle écrite par l'analyste, en phrase ; son libellé sinon. */
function direRegle(s, ref) {
  const r = s.modele.rules[ref];
  const source = r?.feature ? s.lire(`modules/${r.module}/features/${nomCourt(r.feature)}/rules.json`)?.rules?.[r.name ?? nomCourt(ref)] : null;
  try {
    const p = source?.expr && source.entity ? phraseDeLExpression(source.expr) : null;
    if (p) return direLaPhrase(p, vocabulaireDeRegle(s.espace, { module: r.module, entite: source.entity }));
  } catch { /* la phrase ne sait pas la dire : son libellé suffit */ }
  return r?.label ?? r?.description ?? nomCourt(ref);
}

/** Personnes du jeu d'essai qui portent l'un de ces rôles de module, la personne courante exceptée. */
const porteurs = (s, roles) => s.personas.filter(([id, p]) => id !== s.personne && s.moteur.session(p.login).roles.some((r) => roles.includes(r))).map(([id, p]) => ({ id, label: (p.label ?? id).split(',')[0].trim() }));
const comme = (p) => (p ? { type: 'personne', personne: p.id, libelle: `Continuer comme ${p.label}` } : null);

/** Ce qui cache un composant à cette personne : rôles puis condition, de l'extérieur vers l'intérieur. Null : rien. */
function cache(s, c, controles) {
  for (const x of [...c.parents, c]) {
    if (Array.isArray(x.corps.roles) && !x.corps.roles.some((r) => s.session.roles.includes(r))) {
      const roles = liste(x.corps.roles.map((r) => g(s.role(r))), 'ou');
      controles.push({ ok: false, phrase: `Réservé au rôle ${roles}`, detail: `${s.nom} ne l'a pas` });
      return { reponse: `Cet élément n'est montré qu'aux personnes qui ont le rôle ${roles}.`, geste: comme(porteurs(s, x.corps.roles)[0]), ou: versEcran(s) };
    }
    if (!x.corps.when) continue;
    let conditions = null;
    try { ({ conditions } = s.moteur.conditions(s.session, s.q.ecran, { ...saisies(s), ...(s.enr ? { id: s.enr.id } : {}) })); } catch { /* l'écran ne se juge pas : rien à en dire */ }
    if (!conditions) continue;
    const vraie = conditions[x.corps.when] === true;
    const dite = direRegle(s, x.corps.when);
    controles.push({ ok: vraie, phrase: vraie ? 'Sa condition d\'affichage est remplie' : 'Sa condition d\'affichage n\'est pas remplie', detail: dite });
    if (!vraie) return { reponse: `Il n'apparaît que lorsque : ${minuscule(dite)}. Ce n'est pas le cas ici.`, geste: null, ou: versRegle(s, x.corps.when) ?? versEcran(s) };
  }
  return null;
}
/** Saisie en cours, réduite à ce que la personne peut écrire : le moteur refuserait tout le reste. */
const saisies = (s) => Object.fromEntries(Object.entries(s.valeurs).filter(([nom]) => {
  const m = s.e && Object.hasOwn(s.e.members, nom) ? s.e.members[nom] : null;
  return m && !m.computed && !m.readOnly && !m.state && !m.sequence && !m.hidden && s.moteur.niveauEntite(s.session, s.ref, nom) === 'write';
}).map(([nom, v]) => [nom, estObjet(v) && v.id !== undefined && s.e.members[nom].kind === 'relation' ? v.id : v]));

// ---- Corrections : liste fermée, une opération chacune ----------------------------------------------------------------

/** Droit de lecture donné à un rôle de la personne. Seuls les rôles d'un module du projet se modifient. */
function lireObjet(s, cible) {
  const role = s.session.roles.find((r) => s.local(r) && s.modele.moduleRoles[r].entities?.[s.ref]) ?? s.session.roles.find(s.local);
  const r = s.modele.moduleRoles[role];
  const e = s.modele.entities[cible];
  if (!r || !e || e.module !== r.module) return null;
  return { type: 'corriger', cle: 'lire-objet', libelle: `Laisser le rôle ${g(r.label)} lire ${g(e.label.plural ?? e.label.singular)}`, element: { sorte: 'role', module: r.module, nom: r.name }, operation: { op: 'modifierDroits', module: r.module, role: r.name, entite: e.name, acces: 'read' } };
}
function lireChamp(s, nom) {
  const role = s.session.roles.find((r) => { const d = s.modele.moduleRoles[r].entities?.[s.ref]; return s.local(r) && d && d.access !== 'none' && d.attributes?.[nom] === 'none' && s.modele.moduleRoles[r].module === s.e.module; });
  const r = s.modele.moduleRoles[role];
  return r ? { type: 'corriger', cle: 'lire-champ', libelle: `Laisser le rôle ${g(r.label)} lire ce champ`, element: { sorte: 'role', module: r.module, nom: r.name }, operation: { op: 'modifierDroits', module: r.module, role: r.name, entite: s.e.name, attributs: { [nom]: 'read' } } } : null;
}
const elementEcran = (s) => ({ sorte: 'ecran', module: s.ecran.module, fonctionnalite: nomCourt(s.ecran.feature), nom: s.ecran.id });
function montrerChamp(s, nom) {
  if (!s.local(s.q.ecran) || !['form', 'masterDetail'].includes(s.ecran.template)) return null;
  const contenu = s.lire(`modules/${s.ecran.module}/features/${nomCourt(s.ecran.feature)}/screens/${s.ecran.id}.json`)?.content;
  if (!Array.isArray(contenu)) return null;
  const rang = contenu.findLastIndex((n) => composantsDe(n).some((c) => c.nom === 'field' && !c.parents.some((p) => p.nom === 'heading')));
  return { type: 'corriger', cle: 'montrer-champ', libelle: `Montrer ${g(s.e.members[nom].label)} sur cet écran`, element: elementEcran(s), operation: { op: 'ajouterComposant', module: s.ecran.module, ecran: s.ecran.id, position: rang + 1, composant: { field: { bind: nom } } } };
}
function poserBouton(s, t) {
  const e = s.e && ecransDuCycle(s.espace, s.e.module, s.e.name).find((x) => x.nom === s.ecran.id && s.ecran.module === s.e.module);
  return e ? { type: 'corriger', cle: 'poser-bouton', libelle: `Mettre le bouton ${g(t.label)} sur cet écran`, element: elementEcran(s), operation: { op: 'ajouterComposant', module: s.ecran.module, ecran: s.ecran.id, composant: { button: { content: t.label, transition: t.id } }, ...e.place } } : null;
}

// ---- Un champ -----------------------------------------------------------------------------------------------------------

function unChamp(s) {
  const chemin = String(s.q.champ ?? '');
  const [nom, suite] = chemin.split('.');
  const m = s.e?.members[nom];
  if (!m) throw new QuestionInvalide('ce champ n\'existe plus dans le modèle');
  const libelle = m.label ?? nom;
  const controles = [];
  const places = s.composants.filter((c) => c.corps.bind === chemin || c.corps.relation === chemin);
  const valeur = Object.hasOwn(s.valeurs, nom) ? s.valeurs[nom] : s.enr?.[nom];
  const rempli = direValeur(s.modele, m, valeur) !== 'vide';
  const dire = (question, x) => ({ question, controles, geste: null, ou: null, ...x });
  const absent = `Pourquoi ${g(libelle)} n'apparaît-il pas ?`;

  if (!places.length) {
    controles.push({ ok: false, phrase: 'Le champ n\'est pas sur cet écran', detail: `Écran ${g(s.ecran.title)}` });
    return dire(absent, { reponse: 'Personne ne l\'a placé sur cet écran.', geste: montrerChamp(s, nom), ou: versEcran(s) });
  }
  controles.push({ ok: true, phrase: 'Le champ est bien sur l\'écran', detail: `Écran ${g(s.ecran.title)}` });
  const montres = places.map((c) => { const essai = []; return { raison: cache(s, c, essai), essai }; });
  const visible = montres.find((x) => !x.raison);
  controles.push(...(visible ?? montres[0]).essai);
  if (!visible) return dire(absent, montres[0].raison);

  const acces = s.enr ? s.moteur.acces(s.session, s.ref, s.enr) : null;
  const niveau = acces ? acces.niveau(nom) : s.moteur.niveauEntite(s.session, s.ref, nom, (d) => d.create);
  const roles = s.session.roles.filter((r) => s.modele.moduleRoles[r].entities?.[s.ref]);
  const sesRoles = `Rôle${roles.length > 1 ? 's' : ''} ${liste(roles.map((r) => g(s.role(r))))}`;
  if (niveau === 'none') {
    controles.push({ ok: false, phrase: `${s.nom} ne peut pas lire ce champ`, detail: sesRoles });
    return dire(absent, { reponse: `Les droits ${de(s.nom)} cachent ce champ.`, geste: lireChamp(s, nom), ou: roles[0] ? versDroits(s, roles[0], s.ref) : null });
  }

  // L'objet choisi dans une liste : sans droit de le lire, le choix disparaît.
  const cible = m.kind === 'relation' ? m.target : null;
  if (cible && !m.composition && !s.moteur.rolesSur(s.session, cible).length) {
    const lecteurs = Object.entries(s.modele.moduleRoles).filter(([, r]) => (r.entities?.[cible]?.access ?? 'none') !== 'none').map(([r]) => s.role(r));
    controles.push({ ok: true, phrase: `${s.nom} ${niveau === 'write' ? 'peut remplir' : 'peut lire'} ce champ`, detail: sesRoles });
    controles.push({ ok: false, phrase: `Aucun rôle ${de(s.nom)} ne lit l'objet ${g(s.objet(cible))}`, detail: lecteurs.length ? `Le li${lecteurs.length > 1 ? 'sent' : 't'} : ${liste([...new Set(lecteurs)])}` : 'Aucun rôle ne le lit' });
    const geste = lireObjet(s, cible);
    return dire(rempli ? `Pourquoi ${g(libelle)} ne se change-t-il pas ?` : `Pourquoi ${g(libelle)} est-il vide ?`, { reponse: `${s.nom} n'a pas le droit de lire la liste ${g(s.modele.entities[cible].label.plural ?? s.objet(cible))}. L'application cache donc le choix.`, geste, ou: geste ? versDroits(s, `${geste.element.module}:${geste.element.nom}`, cible) : roles[0] ? versDroits(s, roles[0], s.ref) : null });
  }

  const fige = `Pourquoi ${g(libelle)} ne se change-t-il pas ?`;
  const vide = `Pourquoi ${g(libelle)} est-il vide ?`;
  const q = rempli ? fige : vide;
  if (suite) return dire(q, { reponse: `Ce champ montre une valeur lue sur ${g(libelle)}. Il se remplit quand ${g(libelle)} est choisi, et se modifie sur sa propre fiche.`, ou: cible ? versObjet(s, cible) : versMembre(s, nom) });
  if (m.computed) { controles.push({ ok: true, phrase: 'L\'application calcule ce champ', detail: 'Il ne se saisit jamais' }); return dire(q, { reponse: rempli ? 'Sa valeur est calculée par l\'application.' : 'Sa valeur est calculée. Il manque encore de quoi la calculer.', ou: versMembre(s, nom) }); }
  if (m.sequence) return dire(q, { reponse: 'L\'application donne ce numéro elle-même, au moment prévu par le modèle.', ou: versMembre(s, nom) });
  if (m.state) { const w = (s.moteur.workflowsDe.get(s.ref) ?? []).find((x) => x.stateField === nom); return dire(q, { reponse: 'C\'est l\'état du cycle de vie : il change par les boutons, jamais à la main.', ou: w && s.adresse({ sorte: 'cycle', module: w.module, fonctionnalite: nomCourt(w.feature), nom: w.id.split('/').pop() }) ? { libelle: 'Ouvrir le cycle de vie', adresse: s.adresse({ sorte: 'cycle', module: w.module, fonctionnalite: nomCourt(w.feature), nom: w.id.split('/').pop() }) } : null }); }
  if (m.readOnly) { controles.push({ ok: false, phrase: 'Le modèle le dit en lecture seule', detail: m.default ? 'Il a une valeur de départ' : undefined }); return dire(q, { reponse: 'Ce champ est en lecture seule pour tout le monde.', ou: versMembre(s, nom) }); }
  if (niveau === 'read') {
    controles.push({ ok: false, phrase: `${s.nom} peut lire ce champ, pas le remplir`, detail: sesRoles });
    return dire(q, { reponse: `Les droits ${de(s.nom)} ne permettent que de lire ce champ.`, ou: roles[0] ? versDroits(s, roles[0], s.ref) : null });
  }
  const droit = droitSur(s, s.enr ? 'modifier' : 'creer');
  if (droit && droit.reponse !== 'oui') return dire(q, suiteDuDroit(s, droit, controles));
  controles.push({ ok: true, phrase: `${s.nom} peut remplir ce champ`, detail: sesRoles });
  if (places.every((c) => [true, 'true', ''].includes(c.corps.disabled))) return dire(q, { reponse: 'L\'écran le montre sans permettre de le remplir.', ou: versEcran(s) });
  if (cible && !m.composition) {
    const n = s.moteur.magasin.tous(cible).filter((x) => !x._deleted && s.moteur.acces(s.session, cible, x).visible).length;
    controles.push({ ok: n > 0, phrase: n ? `${n} choix possible${n > 1 ? 's' : ''}` : 'Aucun choix possible', detail: `Objet ${g(s.objet(cible))}` });
    if (!n) { const e = s.modele.entities[cible]; const a = s.adresse({ sorte: 'donnees', module: e.module, nom: e.name }); return dire(vide, { reponse: `Il n'y a rien à choisir : ${s.nom} ne voit aucune fiche ${g(s.objet(cible))} dans les données d'essai.`, ou: a ? { libelle: `Ajouter des données d'essai à ${g(s.objet(cible))}`, adresse: a } : versObjet(s, cible) }); }
  }
  return dire(rempli ? `Que dire de ${g(libelle)} ?` : vide, { reponse: rempli ? 'Rien ne le bloque : il se remplit et se change.' : `Rien ne le bloque : ${s.nom} ne l'a pas encore rempli.`, geste: { type: 'champ', champ: nom, libelle: 'Aller au champ' }, ou: versMembre(s, nom) });
}

// ---- Un bouton ---------------------------------------------------------------------------------------------------------

const droitSur = (s, action) => {
  const r = expliquerDroit({ modele: s.modele, essai: s.essai, moteur: s.moteur }, s.espace, { persona: s.personne, entite: s.ref, action, ...(s.enr ? { enregistrement: String(s.enr.id) } : {}) });
  // Un objet dont les droits viennent de son parent n'a pas d'explication propre.
  return r.demande?.entite === s.ref && r.demande.action === action && !r.vide ? r : null;
};
/** Étapes du raisonnement des droits, en contrôles ; le geste et la page du premier blocage. */
function suiteDuDroit(s, r, controles) {
  for (const x of r.etapes) {
    if (x.etat !== 'oui' && x.etat !== 'non' && x.etat !== 'inconnu') continue;
    const roles = x.roles.filter((y) => y.ok !== true || x.etat === 'oui');
    controles.push({ ok: x.etat === 'inconnu' ? null : x.etat === 'oui', phrase: x.phrase.replace(/\.$/, ''), detail: roles.length ? roles.map((y) => `${y.label} : ${y.phrase}`).join(' ; ') : undefined });
  }
  const bloque = r.etapes.find((x) => x.etat === 'non' || x.etat === 'inconnu');
  const autre = r.qui.find((p) => p.id !== s.personne);
  const ou = r.remede?.role?.adresse ? { libelle: `Ouvrir le rôle ${g(r.remede.role.libelle)}`, adresse: r.remede.role.adresse } : bloque?.adresse ? { libelle: 'Ouvrir le cycle de vie', adresse: bloque.adresse } : null;
  return { reponse: [bloque?.phrase ?? r.message, r.remede?.texte].filter(Boolean).map(phrase).join(' '), geste: autre ? comme({ id: autre.id, label: autre.label.split(',')[0].trim() }) : null, ou };
}

function unBouton(s) {
  const { transition, operation } = s.q;
  const cycles = s.moteur.workflowsDe.get(s.ref) ?? [];
  const w = transition ? cycles.find((x) => x.transitions.some((t) => t.id === transition)) : null;
  const t = w?.transitions.find((x) => x.id === transition) ?? null;
  if (transition ? !t : !Object.hasOwn(OPERATIONS, operation)) throw new QuestionInvalide('ce bouton n\'existe plus dans le modèle');
  const places = s.composants.filter((c) => c.nom === 'button' && (transition ? c.corps.transition === transition : c.corps.operation === operation));
  const libelle = texteNu(places[0]?.corps.content) || (t ? t.label : OPERATIONS[operation]);
  const controles = [];
  const a = w && s.adresse({ sorte: 'transition', module: w.module, fonctionnalite: nomCourt(w.feature), cycle: w.id.split('/').pop(), nom: t.id });
  const cycle = a ? { libelle: 'Ouvrir le cycle de vie', adresse: a } : null;
  const dire = (x, present = false) => ({ question: present ? `Que fait ${g(libelle)} ?` : `Pourquoi ${g(libelle)} n'apparaît-il pas ?`, controles, geste: null, ou: null, ...x });

  if (t?.system) return dire({ reponse: 'Ce changement est fait par l\'application elle-même, jamais par une personne. Il n\'a donc pas de bouton.', ou: cycle });
  if (!places.length) {
    controles.push({ ok: false, phrase: 'Le bouton n\'est pas sur cet écran', detail: `Écran ${g(s.ecran.title)}` });
    const geste = t ? poserBouton(s, t) : null;
    return dire({ reponse: 'Le modèle prévoit ce changement d\'état, mais aucun bouton ne le propose ici.', geste, ou: versEcran(s) });
  }
  controles.push({ ok: true, phrase: 'Le bouton est bien sur l\'écran', detail: `Écran ${g(s.ecran.title)}` });
  const montres = places.map((c) => { const essai = []; return { raison: cache(s, c, essai), essai }; });
  const visible = montres.find((x) => !x.raison);
  controles.push(...(visible ?? montres[0]).essai);
  if (!visible) return dire(montres[0].raison);

  if (t && !s.enr) {
    const etat = (code) => g(s.modele.enums[s.e.members[w.stateField]?.enum]?.values.find((v) => v.code === code)?.label ?? code);
    if (!t.from.includes(w.initial) || t.approval) {
      controles.push({ ok: false, phrase: 'La fiche n\'est pas encore enregistrée', detail: `Elle naîtra à l'état ${etat(w.initial)}` });
      return dire({ reponse: t.from.includes(w.initial) ? 'Ce changement ouvre un circuit d\'approbation : la fiche doit d\'abord être enregistrée.' : `${g(libelle)} part de l'état ${liste(t.from.map(etat), 'ou')}. Une fiche nouvelle commence à l'état ${etat(w.initial)}.`, ou: cycle });
    }
    const permis = s.moteur.defauts(s.session, s.ref)._allowed.transitions.includes(t.id);
    if (!permis) {
      const voulus = t.roles.length ? t.roles : [];
      controles.push({ ok: false, phrase: `${s.nom} n'a pas le rôle attendu`, detail: voulus.length ? `Il faut le rôle ${liste(voulus.map((r) => g(s.role(r))), 'ou')}` : undefined });
      return dire({ reponse: `${s.nom} ne peut pas faire ${g(libelle)}.`, geste: voulus.length ? comme(porteurs(s, voulus)[0]) : null, ou: cycle });
    }
    return dire({ reponse: `${s.nom} peut faire ${g(libelle)} dès la création.`, ou: cycle }, true);
  }
  const cible = operation === 'create' && places[0].corps.screen && s.modele.screens[places[0].corps.screen]?.entity;
  const la = cible && cible !== s.ref ? { ...s, ref: cible, e: s.modele.entities[cible], enr: null } : s;
  const r = la.ref ? droitSur(la, t ? t.id : operation === 'create' || (operation === 'save' && !s.enr) ? 'creer' : operation === 'save' ? 'modifier' : 'supprimer') : null;
  if (operation === 'delete' && !s.enr) return dire({ reponse: 'La fiche n\'est pas encore enregistrée : il n\'y a rien à supprimer.', ou: versEcran(s) });
  if (!r) return dire({ reponse: 'Les droits de cet objet viennent de la fiche qui le contient.', ou: versEcran(s) });
  if (r.reponse !== 'oui') { const x = suiteDuDroit(s, r, controles); return dire({ ...x, ou: x.ou ?? cycle }); }
  suiteDuDroit(s, r, controles);
  return dire({ reponse: `${s.nom} peut le faire, ${r.suite || 'maintenant'}.`, ou: cycle ?? versEcran(s) }, true);
}

// ---- Un refus ----------------------------------------------------------------------------------------------------------

const FIXES = { required: 'Il est obligatoire', requiredIf: 'Il est obligatoire dans ce cas', unique: 'Sa valeur est déjà prise', maxLength: 'Il est trop long', pattern: 'Il n\'a pas la forme attendue', format: 'Il n\'a pas la forme attendue', min: 'Il est trop petit', max: 'Il est trop grand', notInPast: 'Il est dans le passé', reference: 'La fiche choisie n\'est pas admise', maxItems: 'Il a trop de lignes' };

function unRefus(s) {
  const message = String(s.q.message ?? '').slice(0, 1000);
  const chemin = String(s.q.champ ?? '');
  const corps = { ...saisies(s), ...(s.enr ? { id: s.enr.id } : {}) };
  let erreurs = [];
  try { erreurs = s.moteur.verifier(s.session, s.ref, corps)?.errors ?? []; } catch { /* le refus se dit par son message */ }
  const x = erreurs.find((y) => y.path === chemin && message.includes(y.message)) ?? erreurs.find((y) => message.includes(y.message)) ?? null;
  const nom = (x?.path ?? chemin).split('.')[0];
  const m = s.e?.members[nom] ?? null;
  const regle = x?.rule ?? Object.entries(s.modele.rules).find(([, r]) => r.entity === s.ref && r.message && message.includes(r.message))?.[0] ?? null;
  const controles = [];
  const valeur = (n) => `${s.e.members[n].label ?? n} : ${direValeur(s.modele, s.e.members[n], s.valeurs[n] ?? s.enr?.[n])}`;
  const contrainte = (s.e?.constraints ?? []).find((c) => c.message ? message.includes(c.message) : c.field === nom && c.rule === x?.code) ?? null;
  const cites = [...new Set([...(regle ? champsLus(s.modele.rules[regle].expr) : []), ...(contrainte ? [contrainte.than, contrainte.field, ...(contrainte.fields ?? []), ...champsLus(contrainte.when), ...champsLus(contrainte.expr)] : []), nom])].filter((n) => n && s.e?.members[n] && !s.e.members[n].hidden).slice(0, 6);
  for (const n of cites) controles.push({ ok: n === nom ? false : null, phrase: valeur(n), detail: n === nom && !regle && !contrainte ? FIXES[x?.code] : undefined });
  let reponse = phrase(message || 'L\'application a refusé');
  let ou = m ? versMembre(s, nom) : s.ref ? versObjet(s, s.ref) : null;
  if (regle) {
    const r = s.modele.rules[regle];
    const dite = r.kind === 'expr' ? direRegle(s, regle) : null;
    controles.push({ ok: false, phrase: `Règle ${g(r.label ?? r.name)}`, detail: dite && dite !== r.label ? `Accepté si : ${minuscule(dite)}` : r.description });
    reponse = `La règle ${g(r.label ?? r.name)} n'est pas respectée. ${reponse}`;
    ou = versRegle(s, regle) ?? ou;
  } else if (contrainte) ou = versObjet(s, s.ref) ?? ou;
  const surLEcran = m && s.composants.some((c) => c.corps.bind === nom || c.corps.relation === nom);
  const premier = surLEcran ? nom : cites.find((n) => s.composants.some((c) => c.corps.bind === n));
  const geste = m && !surLEcran && !m.readOnly && !m.computed ? montrerChamp(s, nom) : premier ? { type: 'champ', champ: premier, libelle: `Corriger ${g(s.e.members[premier].label ?? premier)}` } : null;
  return { question: 'Pourquoi ce refus ?', reponse, controles, geste, ou };
}

// ---- Un écran : ce que la personne n'y voit pas ------------------------------------------------------------------------

/** Ce que le serveur ne lui envoie pas, ou que personne n'a posé : la page, elle, montre déjà le reste à sa place. */
function absents(s) {
  const servis = composantsDe(filtrerContenu(s.ecran.content, new Set(s.session.roles)));
  const sortie = [];
  const noter = (x) => { if (!sortie.some((y) => y.champ === x.champ && y.transition === x.transition && y.operation === x.operation)) sortie.push(x); };
  for (const { nom, corps } of s.composants) {
    if (typeof corps.bind === 'string' && nom === 'field' && s.e?.members[corps.bind.split('.')[0]] && !servis.some((c) => c.corps.bind === corps.bind)) noter({ sujet: 'champ', champ: corps.bind, libelle: s.e.members[corps.bind.split('.')[0]].label ?? corps.bind });
    if (nom !== 'button') continue;
    if (corps.transition && !servis.some((c) => c.corps.transition === corps.transition)) noter({ sujet: 'bouton', transition: corps.transition, libelle: texteNu(corps.content) || corps.transition });
    if (Object.hasOwn(OPERATIONS, corps.operation ?? '') && !servis.some((c) => c.corps.operation === corps.operation)) noter({ sujet: 'bouton', operation: corps.operation, libelle: texteNu(corps.content) || OPERATIONS[corps.operation] });
  }
  if (s.ecran.template === 'form' || s.ecran.template === 'masterDetail') {
    for (const w of s.moteur.workflowsDe.get(s.ref) ?? []) for (const t of w.transitions) if (!t.system && !s.composants.some((c) => c.corps.transition === t.id)) noter({ sujet: 'bouton', transition: t.id, libelle: t.label });
  }
  return sortie;
}

const SUJETS = { champ: unChamp, bouton: unBouton, refus: unRefus };

/**
 * Réponse à une question : { question, reponse, controles: [{ ok: true | false | null, phrase, detail? }], geste, ou }.
 * geste : { type: 'corriger', cle, libelle, element, operation }, { type: 'personne', personne, libelle } ou { type:
 * 'champ', champ, libelle }. Pour le sujet « ecran » : { absents: [question…] }.
 */
export function pourquoi(contexte, espace, q) {
  if (!estObjet(q)) throw new QuestionInvalide('une question est attendue');
  const s = situer(contexte, espace, q);
  if (q.sujet === 'ecran') return { absents: absents(s) };
  if (!Object.hasOwn(SUJETS, q.sujet ?? '')) throw new QuestionInvalide('sujet inconnu');
  const r = SUJETS[q.sujet](s);
  r.controles = r.controles.map(({ detail, ...c }) => ({ ...c, ...(detail ? { detail } : {}) }));
  return r;
}
/** La même réponse, telle que la page la reçoit : une correction y est nommée, jamais écrite. */
export function pourLaPage(r) {
  if (r.geste?.type !== 'corriger') return r;
  const { element, operation, ...geste } = r.geste;
  return { ...r, geste };
}
