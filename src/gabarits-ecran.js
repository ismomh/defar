// Gabarits d'écran (docs/conception-ecrans-scenarios.md, sections 4 et 10, étape 2) : ce qu'il faut pour créer un écran
// sans l'assistant. Fonctions pures sur un espace en mémoire, sans IA ni page : `objetPourUnEcran` dit ce qu'on peut
// montrer d'un objet, `choixDeDepart` propose des choix pour une forme, `composerEcran` transforme des choix en
// opérations typées ordinaires (ajouterEcran, et au besoin l'écran qui va avec, une règle, une entrée de menu, des
// accès). Un écran créé ainsi ne se distingue pas d'un autre : rien n'en garde la trace.
import { ErreurEdition } from './edition.js';
import { lecteurAvecCatalogue } from './phrases-cloisonnement.js';
import { resoudre } from './references.js';
import { libelleParDefaut } from './resolution.js';
import { ETAPES_MAX, ETAPES_MIN, membresLies, membresObligatoires } from './validateur-ecrans-modeles.js';

export const FORMES = Object.freeze(['list', 'form', 'masterDetail', 'dashboard', 'wizard', 'calendar']);
const COLONNES_MAX = 6;
const COLONNES_MIN = 4;
const LIGNES_COLONNES_MAX = 5;
/** Types qui ne tiennent pas dans une cellule de tableau. */
const TYPES_HORS_LISTE = new Set(['image', 'file', 'json']);
const TYPES_FILTRES = new Set(['enum', 'boolean', 'reference']);

const refus = (message, champ) => { throw new ErreurEdition(message, { code: 'choix-invalide', ...(champ ? { champ } : {}) }); };
const objet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const minuscule = (t) => (/^\p{Lu}\p{Lu}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));

/** Nom technique (kebab-case) tiré d'un titre, qui n'est pas dans `pris` (suffixé au besoin). */
export function nomDEcran(titre, pris = []) {
  let base = String(titre ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
  if (!base) return null;
  if (!/^[a-z]/.test(base)) base = `e-${base}`;
  const occupes = new Set(pris);
  let nom = base;
  for (let i = 2; occupes.has(nom); i += 1) nom = `${base}-${i}`;
  return nom;
}

const RE_FONCTIONNALITE = /^modules\/([^/]+)\/features\/([^/]+)\/(.+)$/;
/** Fichiers des fonctionnalités d'un module : [{ fonctionnalite, reste, document }]. */
function fichiersDuModule(espace, module) {
  const sortie = [];
  for (const [f, document] of espace.fichiers) {
    const m = RE_FONCTIONNALITE.exec(f);
    if (m && m[1] === module) sortie.push({ fonctionnalite: m[2], reste: m[3], document });
  }
  return sortie;
}

const libelleDe = (def, nom) => ({ singulier: def?.label?.singular ?? nom, pluriel: def?.label?.plural ?? def?.label?.singular ?? nom });

/** Pourquoi un attribut ne se saisit pas, dans les mots de l'analyste, ou null s'il se saisit. */
function raisonDeLecture(a) {
  if (a.computed) return 'calculé';
  if (a.sequence) return 'numéroté par l\'application';
  if (a.readOnly) return 'rempli par l\'application';
  return null;
}

/** Attributs et relations vers un seul élément d'une définition d'entité, dans leur ordre. */
function champsDe(def) {
  const attributs = Object.entries(def.attributes ?? {}).map(([nom, a]) => ({
    chemin: nom, label: a?.label ?? libelleParDefaut(nom), type: a?.type ?? null, requis: a?.required === true, lecture: raisonDeLecture(a ?? {}),
    ...(a?.multiline ? { long: true } : {}), ...(a?.renderOnly ? { specimen: true } : {}),
  }));
  const relations = Object.entries(def.relations ?? {})
    .filter(([, r]) => r?.kind === 'manyToOne' || r?.kind === 'oneToOne')
    .map(([nom, r]) => ({ chemin: nom, label: r.label ?? libelleParDefaut(nom), type: 'relation', requis: r.required === true, lecture: r.readOnly ? 'rempli par l\'application' : null, cible: r.target }));
  return [...attributs, ...relations];
}

/** Colonnes d'un tableau : l'attribut qui nomme l'objet, puis les autres, sans texte long ni fichier. */
function colonnesDe(def, champs, max) {
  const convient = champs.filter((c) => !c.long && !c.specimen && !TYPES_HORS_LISTE.has(c.type));
  const premier = convient.filter((c) => c.chemin === def.display);
  const reste = convient.filter((c) => c.chemin !== def.display);
  // Obligatoires d'abord, dans l'ordre de l'objet ; les autres complètent jusqu'au minimum utile.
  const requis = reste.filter((c) => c.requis);
  const autres = reste.filter((c) => !c.requis);
  const choisies = [...premier, ...requis].slice(0, max);
  for (const c of autres) if (choisies.length < Math.min(COLONNES_MIN, max)) choisies.push(c);
  const ordre = new Map(champs.map((c, i) => [c.chemin, i]));
  return [...choisies.slice(0, 1), ...choisies.slice(1).sort((a, b) => ordre.get(a.chemin) - ordre.get(b.chemin))].map((c) => c.chemin);
}

/**
 * Ce qu'un écran peut montrer d'un objet du module, avec les formes possibles et la raison de celles qui ne le sont
 * pas. Rend null si l'objet n'existe pas dans le module (un objet d'un module utilisé n'a pas d'écran ici).
 */
export function objetPourUnEcran(espace, module, entite) {
  const domaine = espace.fichiers.get(`modules/${module}/domain.json`);
  const def = domaine?.entities?.[entite];
  if (!objet(def)) return null;
  const lc = lecteurAvecCatalogue(espace);
  const label = libelleDe(def, entite);
  const champs = champsDe(def);
  const fichiers = fichiersDuModule(espace, module);
  const duModule = (ref) => typeof ref === 'string' && resoudre(ref, module).module === module && resoudre(ref, module).nom === entite;
  const cycle = fichiers.map((f) => f.document).find((d) => d?.type === 'workflow' && duModule(d.entity)) ?? null;
  const etat = cycle?.stateField ?? null;
  const transitions = (cycle?.transitions ?? []).filter((t) => t?.id && !t.system).map((t) => ({
    id: t.id, label: t.label ?? t.id, approbation: Boolean(t.approval), depart: !cycle.initial || [t.from].flat().includes(cycle.initial),
  }));
  // Lignes d'une composition : saisies avec leur parent (droits du parent), donc dans son formulaire.
  const lignes = Object.entries(def.relations ?? {}).filter(([, r]) => r?.composition).map(([nom, r]) => {
    const cible = resoudre(String(r.target), module);
    const enfant = lc(`modules/${cible.module}/domain.json`)?.entities?.[cible.nom];
    return { relation: nom, label: r.label ?? libelleParDefaut(nom), colonnes: enfant ? colonnesDe(enfant, champsDe(enfant).filter((c) => !(c.type === 'relation' && c.chemin === r.inverse)), LIGNES_COLONNES_MAX) : [] };
  }).filter((l) => l.colonnes.length);
  const parents = Object.entries(domaine.entities).filter(([, d]) => Object.values(d?.relations ?? {}).some((r) => r?.composition && duModule(r.target)))
    .map(([nom, d]) => ({ entite: nom, label: libelleDe(d, nom).singulier }));
  const ecrans = fichiers.filter((f) => f.reste.startsWith('screens/') && duModule(f.document?.entity))
    .map((f) => ({ id: f.document.id, titre: f.document.title ?? f.document.id, forme: f.document.template, fonctionnalite: f.fonctionnalite }));
  // Règles qui choisissent des enregistrements, sans précision à donner.
  const filtres = fichiers.filter((f) => f.reste === 'rules.json').flatMap((f) => Object.entries(f.document?.rules ?? {}))
    .filter(([, r]) => r?.usage === 'filter' && duModule(r.entity) && !Object.values(r.params ?? {}).some((p) => p?.required))
    .map(([nom, r]) => ({ nom, label: r.label ?? nom }));
  // « Les miens » : une relation vers la personne connectée, si aucune règle ne le dit déjà.
  const personnes = espace.fichiers.get('app.json')?.auth?.user?.entity;
  const miens = personnes ? champs.filter((c) => c.type === 'relation' && qualifie(c.cible, module) === qualifie(personnes, module)).map((c) => ({ chemin: c.chemin, label: c.label })) : [];
  const dates = champs.filter((c) => c.type === 'date' || c.type === 'datetime').map((c) => c.chemin);
  // Un spécimen de signature se dépose par un formulaire, et nulle part ailleurs.
  const saisis = champs.filter((c) => !c.lecture && !c.specimen);
  const specimenRequis = champs.find((c) => c.specimen && c.requis);
  const formes = {
    list: null, form: null, masterDetail: null, dashboard: null,
    wizard: specimenRequis ? `« ${specimenRequis.label} » est un spécimen de signature : il se dépose par un formulaire.` : saisis.length + lignes.length < ETAPES_MIN ? `« ${label.singulier} » n'a pas assez de champs à saisir pour deux étapes.` : null,
    calendar: dates.length ? null : `« ${label.singulier} » n'a pas de date.`,
  };
  return {
    entite, label, nomme: def.display ?? null, champs, etat, transitions, lignes, parents, ecrans, filtres, miens, dates,
    formes: FORMES.map((id) => ({ id, impossible: formes[id] })),
  };
}
const qualifie = (ref, module) => { const r = resoudre(String(ref), module); return `${r.module}:${r.nom}`; };

/** Champs proposés d'office dans un formulaire : obligatoires d'abord, l'état et les champs remplis par l'application à part. */
function champsDuFormulaire(o, { specimens = false } = {}) {
  const saisis = o.champs.filter((c) => !c.lecture && (specimens || !c.specimen) && c.chemin !== o.etat);
  const lus = o.champs.filter((c) => c.lecture && c.chemin !== o.etat && !c.specimen);
  return { saisis: [...saisis.filter((c) => c.requis), ...saisis.filter((c) => !c.requis)].map((c) => c.chemin), lus: lus.map((c) => c.chemin) };
}

/** Choix proposés pour une forme (section 4, « Choix de départ ») : tous modifiables. */
export function choixDeDepart(o, forme) {
  const colonnes = () => {
    const def = { display: o.nomme };
    const liste = colonnesDe(def, o.champs, COLONNES_MAX);
    if (o.etat && !liste.includes(o.etat)) { if (liste.length >= COLONNES_MAX) liste.pop(); liste.push(o.etat); }
    return liste;
  };
  const filtres = o.champs.filter((c) => TYPES_FILTRES.has(c.type) && !c.specimen).map((c) => c.chemin);
  const formulaire = o.ecrans.find((e) => e.forme === 'form');
  const { saisis, lus } = champsDuFormulaire(o, { specimens: forme === 'form' });
  const toutes = o.transitions.map((t) => t.id);
  const ouvre = formulaire ? { ecran: formulaire.id } : { nouveau: true };
  switch (forme) {
    case 'list': return {
      titre: o.label.pluriel, colonnes: colonnes(), tri: o.nomme ? [o.nomme] : [], filtres: o.etat ? [o.etat] : filtres.slice(0, 1),
      recherche: o.champs.filter((c) => c.type === 'text' && !c.long && c.chemin === o.nomme).map((c) => c.chemin), filtre: null, ouvre, creer: true,
    };
    case 'form': return {
      titre: o.label.singulier, sections: [{ titre: 'Informations', champs: saisis }, ...(lus.length ? [{ titre: 'Suivi', champs: lus }] : [])],
      lignes: o.lignes.map((l) => l.relation), enregistrer: true, supprimer: false, transitions: toutes,
    };
    case 'masterDetail': return { titre: `${o.label.pluriel} à traiter`, colonnes: colonnes().slice(0, COLONNES_MIN), tri: [], filtre: null, champs: [...saisis, ...lus], lignes: o.lignes.map((l) => l.relation), enregistrer: false, transitions: toutes };
    case 'dashboard': return { titre: `Suivi : ${minuscule(o.label.pluriel)}`, indicateurs: [
      { genre: 'chiffre', entite: o.entite, filtre: null, mesure: 'count' },
      ...(filtres.length ? [{ genre: 'graphique', entite: o.entite, filtre: null, mesure: 'count', groupe: o.etat ?? filtres[0] }] : []),
    ] };
    case 'wizard': {
      // Deux étapes au moins (R2) : les lignes à part quand il y en a, sinon les champs en deux moitiés.
      const lignes = o.lignes.map((l) => ({ titre: l.label, champs: [], lignes: [l.relation] }));
      const moitie = Math.ceil(saisis.length / 2);
      const etapes = lignes.length ? [{ titre: 'Informations', champs: saisis, lignes: [] }, ...lignes]
        : [{ titre: 'Informations', champs: saisis.slice(0, moitie), lignes: [] }, { titre: 'Précisions', champs: saisis.slice(moitie), lignes: [] }];
      return { titre: `Nouveau : ${minuscule(o.label.singulier)}`, etapes: etapes.filter((e) => e.champs.length || e.lignes.length), transitions: o.transitions.filter((t) => t.depart && !t.approbation).map((t) => t.id) };
    }
    case 'calendar': {
      const type = (c) => o.champs.find((x) => x.chemin === c)?.type;
      const [debut, ...suite] = o.dates;
      return {
        titre: `Calendrier : ${minuscule(o.label.pluriel)}`, debut: debut ?? null, fin: suite.find((d) => type(d) === type(debut)) ?? null, ligne: null,
        libelle: o.nomme ?? debut ?? null, couleur: o.etat && type(o.etat) === 'enum' ? o.etat : null, filtre: null, ouvre, vue: 'month',
      };
    }
    default: return refus(`« ${forme} » n'est pas une forme d'écran`, 'forme');
  }
}

// ---- Composition ----------------------------------------------------------------------------------------------------

const champEcran = (chemin) => ({ field: { bind: chemin } });
/** Champs sur deux colonnes. */
const grille = (chemins) => ({ columns: { cols: 2, content: chemins.map(champEcran) } });
const liste = (v, nom) => { if (v === undefined || v === null) return []; if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) refus(`les choix « ${nom} » sont une liste`, nom); return v; };
const texte = (v, nom, defaut) => { const t = typeof v === 'string' ? v.trim() : ''; if (t) return t; return defaut ?? refus(`« ${nom} » est à remplir`, nom); };

/** Compose le contenu d'un écran d'une forme, d'après les choix ; lève un refus si un choix ne tient pas. */
function contenuDe(o, forme, titre, c, ecranOuvert, objetDe) {
  const connus = new Set(o.champs.map((x) => x.chemin));
  const verifier = (chemins, nom) => {
    const inconnu = chemins.find((x) => !connus.has(String(x).replace(/^-/, '').split('.')[0]));
    if (inconnu) refus(`« ${inconnu} » n'est pas un champ de « ${o.label.singulier} »`, nom);
    const specimen = forme !== 'form' && o.champs.find((x) => x.specimen && chemins.includes(x.chemin));
    if (specimen) refus(`« ${specimen.label} » est un spécimen de signature : il ne se dépose que par un formulaire`, nom);
    return chemins;
  };
  const tableauDeLignes = (relation) => {
    const l = o.lignes.find((x) => x.relation === relation) ?? refus(`« ${relation} » n'est pas une liste de lignes de « ${o.label.singulier} »`, 'lignes');
    return { table: { relation, bind: l.colonnes, empty: 'Aucune ligne' } };
  };
  const boutonsDuCycle = () => {
    const ids = liste(c.transitions, 'transitions');
    return ids.map((id, i) => {
      const t = o.transitions.find((x) => x.id === id) ?? refus(`l'action « ${id} » n'existe pas dans le cycle de vie`, 'transitions');
      return { button: { ...(i === 0 ? { primary: true } : {}), content: t.label, transition: id } };
    });
  };
  const enregistrer = (principal) => ({ button: { ...(principal ? { primary: true } : {}), content: 'Enregistrer', operation: 'save' } });
  const tableau = (plus = {}) => {
    const colonnes = verifier(liste(c.colonnes, 'colonnes'), 'colonnes');
    if (!colonnes.length) refus('choisissez au moins une colonne', 'colonnes');
    const tri = verifier(liste(c.tri, 'tri'), 'tri');
    const recherche = verifier(liste(c.recherche, 'recherche'), 'recherche');
    const filtres = verifier(liste(c.filtres, 'filtres'), 'filtres');
    return {
      table: {
        bind: colonnes, ...(c.filtre ? { filter: c.filtre } : {}), ...(tri.length ? { sort: tri } : {}), ...(recherche.length ? { search: recherche } : {}),
        ...(filtres.length ? { filters: filtres } : {}), ...plus, empty: 'Rien à afficher',
      },
    };
  };
  switch (forme) {
    case 'list': {
      const creer = c.creer !== false && ecranOuvert ? [{ button: { primary: true, icon: 'plus', content: 'Ajouter', operation: 'create', screen: ecranOuvert } }] : [];
      return [{ heading: { title: titre, ...(creer.length ? { content: creer } : {}) } }, tableau({ ...(ecranOuvert ? { screen: ecranOuvert } : {}), paged: true })];
    }
    case 'form': {
      const sections = (c.sections ?? []).map((s, i) => ({ titre: texte(s?.titre, 'titre de section', `Section ${i + 1}`), champs: verifier(liste(s?.champs, 'champs'), 'champs') })).filter((s) => s.champs.length);
      const lignes = liste(c.lignes, 'lignes').map((r) => ({ card: { title: o.lignes.find((x) => x.relation === r)?.label ?? r, content: [tableauDeLignes(r)] } }));
      if (!sections.length && !lignes.length) refus('choisissez au moins un champ', 'sections');
      const actions = boutonsDuCycle();
      const boutons = [
        ...(c.supprimer ? [{ button: { ghost: true, content: 'Supprimer', operation: 'delete' } }] : []),
        ...(c.enregistrer !== false ? [enregistrer(!actions.length)] : []), ...actions,
      ];
      return [
        { heading: { title: titre, ...(o.etat ? { content: [champEcran(o.etat)] } : {}) } },
        ...sections.map((s) => ({ card: { title: s.titre, content: [grille(s.champs)] } })), ...lignes,
        ...(boutons.length ? [{ row: { align: 'end', content: boutons } }] : []),
      ];
    }
    case 'masterDetail': {
      const champs = verifier(liste(c.champs, 'champs'), 'champs');
      const lignes = liste(c.lignes, 'lignes').map(tableauDeLignes);
      if (!champs.length && !lignes.length) refus('choisissez au moins un champ de la fiche', 'champs');
      const actions = boutonsDuCycle();
      const boutons = [...(c.enregistrer ? [enregistrer(!actions.length)] : []), ...actions];
      return [{ heading: { title: titre } }, { columns: { cols: 2, content: [
        tableau({ selectable: true }),
        { card: { title: o.label.singulier, content: [...(champs.length ? [grille(champs)] : []), ...lignes], ...(boutons.length ? { slots: { footer: boutons } } : {}) } },
      ] } }];
    }
    case 'dashboard': {
      const indicateurs = c.indicateurs ?? [];
      if (!Array.isArray(indicateurs) || !indicateurs.length) refus('ajoutez au moins un indicateur', 'indicateurs');
      const pris = [];
      const composer = (x) => {
        const cible = objetDe(x?.entite ?? o.entite);
        const nomme = (chemin) => cible.champs.find((f) => f.chemin === chemin)?.label ?? refus(`« ${chemin} » n'est pas un champ de « ${cible.label.singulier} »`, 'indicateurs');
        const mesure = x.mesure ?? 'count';
        const [fonction, chemin] = String(mesure).split(':');
        const quoi = mesure === 'count' ? cible.label.pluriel : `${{ sum: 'Total', avg: 'Moyenne', min: 'Minimum', max: 'Maximum' }[fonction] ?? refus(`le calcul « ${mesure} » n'est pas proposé`, 'indicateurs')} : ${minuscule(nomme(chemin))}`;
        const groupe = x.genre === 'chiffre' ? null : x.groupe ?? refus('un graphique ou un tableau se range selon un champ', 'indicateurs');
        const parQuoi = groupe ? nomme(String(groupe).split(':').at(-1)) : null;
        const label = texte(x.libelle, 'libellé', parQuoi ? `${quoi} par ${minuscule(parQuoi)}` : quoi);
        const id = nomDEcran(label, pris);
        pris.push(id);
        const commun = { id, ...(x.genre === 'tableau' ? {} : { label }), entity: cible.entite, ...(x.filtre ? { filter: x.filtre } : {}), ...(groupe ? { group: x.genre === 'tableau' ? [groupe] : groupe } : {}), measure: x.genre === 'tableau' ? [mesure] : mesure };
        if (x.genre === 'chiffre') return { kpi: commun };
        if (x.genre === 'graphique') return { chart: { ...commun, kind: x.dessin ?? 'bar' } };
        if (x.genre === 'tableau') return { card: { title: label, content: [{ table: commun }] } };
        return refus('un indicateur est un chiffre, un graphique ou un tableau', 'indicateurs');
      };
      const composes = indicateurs.map(composer);
      const chiffres = composes.filter((n) => n.kpi);
      const reste = composes.filter((n) => !n.kpi);
      return [{ heading: { title: titre } }, ...(chiffres.length ? [{ columns: { cols: Math.min(4, Math.max(2, chiffres.length)), content: chiffres } }] : []), ...reste];
    }
    case 'wizard': {
      const etapes = (c.etapes ?? []).map((e, i) => ({ titre: texte(e?.titre, 'nom de l\'étape', `Étape ${i + 1}`), champs: verifier(liste(e?.champs, 'champs'), 'champs'), lignes: liste(e?.lignes, 'lignes').map(tableauDeLignes) }));
      if (etapes.length < ETAPES_MIN || etapes.length > ETAPES_MAX) refus(`un assistant de saisie a de ${ETAPES_MIN} à ${ETAPES_MAX} étapes`, 'etapes');
      const vide = etapes.find((e) => !e.champs.length && !e.lignes.length);
      if (vide) refus(`l'étape « ${vide.titre} » est vide : donnez-lui un champ, ou retirez-la`, 'etapes');
      const actions = boutonsDuCycle();
      return [{ heading: { title: titre } }, { wizard: { label: titre,
        content: etapes.map((e) => ({ step: { label: e.titre, content: [...(e.champs.length ? [grille(e.champs)] : []), ...e.lignes] } })),
        slots: { actions: [{ button: { ghost: true, content: 'Abandonner', operation: 'cancel' } }, enregistrer(!actions.length), ...actions] },
      } }];
    }
    default: {
      const debut = c.debut || refus('choisissez la date de début', 'debut');
      const type = (chemin) => o.champs.find((x) => x.chemin === chemin)?.type;
      if (!o.dates.includes(debut)) refus(`« ${debut} » n'est pas une date de « ${o.label.singulier} »`, 'debut');
      if (c.fin && (c.fin === debut || type(c.fin) !== type(debut))) refus('la fin est une autre date, du même type que le début', 'fin');
      verifier([c.ligne, c.libelle, c.couleur].filter(Boolean), 'libelle');
      return [{ heading: { title: titre } }, { calendar: {
        id: 'calendrier', label: titre, from: debut, ...(c.fin ? { to: c.fin } : {}), ...(c.ligne ? { lane: c.ligne } : {}), ...(c.libelle ? { bind: c.libelle } : {}), ...(c.couleur ? { color: c.couleur } : {}),
        ...(c.filtre ? { filter: c.filtre } : {}), ...(ecranOuvert ? { screen: ecranOuvert } : {}), view: c.vue ?? 'month', empty: 'Rien sur la période',
      } }];
    }
  }
}

/**
 * Ce qu'un écran de saisie laisserait en défaut, sans que le validateur le dise (R1 et champs obligatoires oubliés) :
 * [{ code, message }], à lire comme des avertissements : l'écran se crée quand même.
 */
export function remarquesDeLEcran(espace, module, ecran) {
  const def = espace.fichiers.get(`modules/${module}/domain.json`)?.entities?.[ecran?.entity];
  if (!def || !['form', 'wizard'].includes(ecran.template)) return [];
  const remarques = [];
  const lies = new Set(membresLies(ecran.content));
  const oublies = membresObligatoires(def).filter((m) => !lies.has(m.nom));
  if (oublies.length) {
    const noms = oublies.map((m) => `« ${m.label ?? libelleParDefaut(m.nom)} »`).join(', ');
    remarques.push({ code: 'obligatoire-oublie', membres: oublies.map((m) => m.nom), message: `${noms} : obligatoire${oublies.length > 1 ? 's' : ''}, mais absent${oublies.length > 1 ? 's' : ''} de l'écran. On ne pourra pas créer d'enregistrement par ici.` });
  }
  if (!/"operation":"save"|"transition":"/.test(JSON.stringify(ecran.content))) remarques.push({ code: 'sans-enregistrement', message: 'Aucun bouton n\'enregistre : ce qui est saisi serait perdu.' });
  return remarques;
}

export const nomDeRegle = (titre, pris) => {
  const mots = (nomDEcran(titre) ?? 'filtre').split('-');
  const base = mots.map((m, i) => (i ? m.charAt(0).toUpperCase() + m.slice(1) : m)).join('');
  let nom = base;
  for (let i = 2; pris.has(nom); i += 1) nom = `${base}${i}`;
  return nom;
};

/**
 * Transforme des choix en opérations. Demande : { module, fonctionnalite, entite, forme, titre, nom?, choix, menu?, roles? }.
 *   choix.filtre : nom d'une règle, ou { miens: chemin } (la règle est créée, ou reprise si une autre dit déjà cela) ;
 *   choix.ouvre : { ecran } existant, { nouveau: true, titre? } (formulaire créé dans le même geste) ou null ;
 *   menu : { libelle, icone?, groupe? } ; roles : rôles du module à qui donner la fonctionnalité.
 * Rend { operations, ecran, compagnon, remarques }. Les opérations se suivent : règle, écran ouvert, écran, menu, accès.
 */
export function composerEcran(espace, { module, fonctionnalite, entite, forme, titre, nom = null, choix = {}, menu = null, roles = [] }) {
  if (!FORMES.includes(forme)) refus(`« ${forme} » n'est pas une forme d'écran`, 'forme');
  const objets = new Map();
  const objetDe = (e) => {
    if (!objets.has(e)) objets.set(e, objetPourUnEcran(espace, module, e) ?? refus(`l'objet « ${e} » n'existe pas dans ce module`, 'entite'));
    return objets.get(e);
  };
  const o = objetDe(entite);
  const impossible = o.formes.find((f) => f.id === forme).impossible;
  if (impossible) refus(impossible, 'forme');
  if (!espace.fichiers.has(`modules/${module}/features/${fonctionnalite}/feature.json`)) refus('cette fonctionnalité n\'existe pas', 'fonctionnalite');
  const t = texte(titre, 'titre');
  const fichiers = fichiersDuModule(espace, module);
  const ecrans = fichiers.filter((f) => f.reste.startsWith('screens/'));
  const pris = ecrans.map((f) => f.document?.id ?? f.reste.slice(8, -5));
  const memeTitre = (x) => ecrans.some((f) => f.fonctionnalite === fonctionnalite && String(f.document?.title ?? '').trim().toLowerCase() === x.toLowerCase());
  if (memeTitre(t)) refus(`un écran de cette fonctionnalité s'appelle déjà « ${t} » : donnez-lui un autre titre`, 'titre');
  if (nom && pris.includes(nom)) refus(`le nom technique « ${nom} » est déjà pris par un autre écran du module`, 'nom');
  const id = nom || nomDEcran(t, pris) || refus('ce titre ne donne pas de nom technique : écrivez-le dans le détail', 'nom');
  pris.push(id);

  const operations = [];
  const lieu = { module, fonctionnalite };
  // Données visibles : une règle nommée, reprise ou créée.
  let filtre = choix.filtre ?? null;
  if (objet(filtre)) {
    const lien = o.miens.find((m) => m.chemin === filtre.miens) ?? refus('ce choix de données n\'existe pas pour cet objet', 'filtre');
    const regles = fichiers.filter((f) => f.reste === 'rules.json').flatMap((f) => Object.entries(f.document?.rules ?? {}));
    const existante = regles.find(([, r]) => r.usage === 'filter' && r.rule === 'currentUser' && r.with?.field === lien.chemin && resoudre(String(r.entity), module).nom === entite);
    if (existante) filtre = existante[0];
    else {
      const label = `${o.label.pluriel} : ${minuscule(lien.label)} connecté`;
      filtre = nomDeRegle(`${o.label.pluriel} ${lien.chemin} connecte`, new Set(regles.map(([n]) => n)));
      operations.push({ op: 'ajouterRegle', ...lieu, regle: filtre, definition: { label, usage: 'filter', entity: entite, rule: 'currentUser', with: { field: lien.chemin } } });
    }
  } else if (filtre && !o.filtres.some((f) => f.nom === filtre)) refus(`la règle « ${filtre} » ne choisit pas des enregistrements de « ${o.label.singulier} »`, 'filtre');

  // Écran qui va avec : le formulaire qu'ouvre une ligne, créé avant celui qui l'ouvre.
  let compagnon = null;
  let ouvert = null;
  if (forme === 'list' || forme === 'calendar') {
    if (choix.ouvre?.ecran) {
      if (!pris.includes(choix.ouvre.ecran) || choix.ouvre.ecran === id) refus(`l'écran « ${choix.ouvre.ecran} » n'existe pas dans ce module`, 'ouvre');
      ouvert = choix.ouvre.ecran;
    } else if (choix.ouvre?.nouveau) {
      const depart = choixDeDepart(o, 'form');
      let titreCompagnon = texte(choix.ouvre.titre, 'titre de la fiche', depart.titre);
      if (memeTitre(titreCompagnon) || titreCompagnon.toLowerCase() === t.toLowerCase()) {
        if (choix.ouvre.titre) refus(`un écran de cette fonctionnalité s'appelle déjà « ${titreCompagnon} »`, 'ouvre');
        titreCompagnon = `Fiche : ${minuscule(titreCompagnon)}`;
      }
      ouvert = nomDEcran(titreCompagnon, pris);
      compagnon = { op: 'ajouterEcran', ...lieu, ecran: ouvert, titre: titreCompagnon, gabarit: 'form', entite, contenu: contenuDe(o, 'form', titreCompagnon, depart, null, objetDe) };
      operations.push(compagnon);
    }
  }
  const contenu = contenuDe(o, forme, t, { ...choix, filtre }, ouvert, objetDe);
  const principal = { op: 'ajouterEcran', ...lieu, ecran: id, titre: t, gabarit: forme, ...(forme === 'dashboard' ? {} : { entite }), contenu };
  operations.push(principal);

  if (menu) {
    const libelle = texte(menu.libelle, 'libellé du menu', t);
    const entrees = fichiers.filter((f) => f.reste === 'feature.json').flatMap((f) => (f.document?.menu ?? []).map((m) => m.id));
    const entree = nomDEcran(libelle, entrees) ?? id;
    operations.push({ op: 'ajouterEntreeMenu', ...lieu, entree: { id: entree, label: libelle, ...(menu.icone ? { icon: menu.icone } : {}), screen: id } });
    if (menu.groupe) operations.push({ op: 'ajouterGroupeMenu', groupe: menu.groupe, entrees: [`${module}:${entree}`] });
  }
  const declares = espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {};
  for (const role of roles) {
    if (!declares[role]) refus(`le rôle « ${role} » n'existe pas dans ce module`, 'roles');
    if (!(declares[role].features ?? []).includes(fonctionnalite)) operations.push({ op: 'accorderFonctionnalite', module, role, fonctionnalite });
  }

  // Remarques : l'écran et son compagnon, puis qui le verra.
  const remarques = [principal, compagnon].filter(Boolean).flatMap((e) => remarquesDeLEcran(espace, module, { template: e.gabarit, entity: e.entite, content: e.contenu }));
  const ouvrants = Object.entries(declares).filter(([r, d]) => roles.includes(r) || (d.features ?? []).includes(fonctionnalite));
  if (!ouvrants.length) remarques.push({ code: 'sans-acces', message: 'Aucun rôle n\'ouvre cette fonctionnalité : personne ne verra cet écran.' });
  const montres = forme === 'dashboard' ? [...new Set((choix.indicateurs ?? []).map((x) => x?.entite ?? entite))] : [entite];
  for (const e of montres) {
    const { label, parents } = objetDe(e);
    // Un enfant de composition suit les droits de son parent.
    if (parents.length) continue;
    const sansDroit = ouvrants.filter(([, d]) => { const x = d.entities?.[e]; return !x || (typeof x === 'string' ? x : x.access ?? 'none') === 'none'; });
    if (sansDroit.length) remarques.push({ code: 'role-sans-droit', roles: sansDroit.map(([r]) => r), message: `${sansDroit.map(([r, d]) => `« ${d.label ?? r} »`).join(', ')} : aucun droit sur « ${label.pluriel} ». L'écran leur resterait vide tant que la matrice des droits ne le dit pas.` });
  }
  return { operations, ecran: id, compagnon: compagnon?.ecran ?? null, remarques };
}
