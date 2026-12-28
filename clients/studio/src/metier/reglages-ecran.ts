// Réglages propres à chaque composant d'un écran, côté calcul : ce qu'un champ, un bouton, un tableau, un indicateur,
// un graphique, un calendrier, une section ou un message laisse choisir, et les changements que donne chaque choix.
// Tout passe par l'opération ordinaire `modifierComposant` ; aucun accès à la page ni au réseau.
import { champsMelanges, rangerLesChamps } from '../../../../src/studio/agencement-ecran.js';
import type { Fiche } from '../api/types';
import type { Option } from '../atelier/champs';
import { avecActuel } from './cycles';
import type { AvecChoix, Composant } from './ecrans';
import { ICONES_DE_BLOC } from './icones';

export interface ChampObjet { chemin: string; label: string; type: string; requis?: boolean; long?: boolean }
export interface ObjetDuModule { nom: string; label: string; pluriel: string; etat: string | null; dates: string[]; filtres: { nom: string; label: string }[]; ecrans: { id: string; titre: string; forme: string }[]; champs: ChampObjet[] }
export interface ReglagesEcran { objets: ObjetDuModule[]; remarques: { code: string; message: string; membres?: string[] }[] }

/** Un choix et ce qu'il écrit : des attributs (`null` retire), et parfois un autre type de composant. */
export interface Changement { changements: Record<string, unknown>; type?: string }
export interface Reglage {
  cle: string; label: string; type: 'texte' | 'zone' | 'nombre' | 'choix' | 'etiquettes' | 'bascule';
  valeur: any; options?: Option[]; vide?: string; ajouter?: string; aide?: string; requis?: boolean;
  ecrire: (v: any) => Changement | { erreur: string };
}

const liste = <T,>(x: T | T[] | undefined | null): T[] => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const typeDe = (c: Composant) => Object.keys(c.attendu)[0]!;
const vrai = (v: unknown) => v !== undefined && v !== null && v !== false && v !== 'false';
const NOMBRES = ['integer', 'decimal', 'amount'];
const REPARTIS = ['enum', 'boolean', 'relation', 'reference'];
const nomLocal = (ref: unknown, module: string | undefined) => { const [a, b] = String(ref ?? '').split(':'); return b === undefined ? a! : a === module ? b : ''; };

export const mesuresDe = (o: ObjetDuModule): Option[] => [{ valeur: 'count', libelle: 'Combien il y en a' }, ...o.champs.filter((c) => NOMBRES.includes(c.type)).flatMap((c) => [
  { valeur: `sum:${c.chemin}`, libelle: `Total : ${c.label}` }, { valeur: `avg:${c.chemin}`, libelle: `Moyenne : ${c.label}` }, { valeur: `min:${c.chemin}`, libelle: `Plus petit : ${c.label}` }, { valeur: `max:${c.chemin}`, libelle: `Plus grand : ${c.label}` },
])];
export const groupesDe = (o: ObjetDuModule): Option[] => [
  ...o.champs.filter((c) => REPARTIS.includes(c.type)).map((c) => ({ valeur: c.chemin, libelle: c.label })),
  ...o.champs.filter((c) => o.dates.includes(c.chemin)).flatMap((c) => [{ valeur: `month:${c.chemin}`, libelle: `${c.label}, par mois` }, { valeur: `year:${c.chemin}`, libelle: `${c.label}, par année` }]),
];
/** Répartition proposée d'office : l'état d'abord. */
export const groupeDOffice = (o: ObjetDuModule): string | null => o.etat ?? (groupesDe(o)[0]?.valeur as string | undefined) ?? null;
export const DESSINS: Option[] = [{ valeur: 'bar', libelle: 'Des barres' }, { valeur: 'line', libelle: 'Une courbe' }, { valeur: 'pie', libelle: 'Des secteurs' }];

/** Objet dont un composant montre les données : le sien, sinon celui de l'écran ; null s'il vient d'un autre module. */
export function objetDuComposant(f: Fiche, c: Composant, r: ReglagesEcran | undefined): ObjetDuModule | null {
  const p = c.attendu[typeDe(c)] ?? {};
  if (p.relation !== undefined) return null;
  const nom = nomLocal(p.entity ?? f.entite, f.module);
  return r?.objets.find((o) => o.nom === nom) ?? null;
}

const poser = (cle: string) => (v: unknown): Changement => ({ changements: { [cle]: v === '' || v === undefined ? null : v } });
const basculer = (cle: string) => (v: boolean): Changement => ({ changements: { [cle]: v ? true : null } });

function filtre(o: ObjetDuModule | null, p: Record<string, any>, vide: string): Reglage[] {
  const regles: Option[] = (o?.filtres ?? []).map((x) => ({ valeur: x.nom, libelle: x.label }));
  if (!regles.length && p.filter === undefined) return [];
  return [{ cle: 'filter', label: 'Données montrées', type: 'choix', vide, valeur: p.filter ?? null, options: avecActuel(regles, p.filter, typeof p.filter === 'string' ? `Règle : ${p.filter}` : 'Une règle avec ses paramètres'), ecrire: poser('filter') }];
}
const vide = (p: Record<string, any>, d = 'Rien à afficher'): Reglage => ({ cle: 'empty', label: 'Quand il n\'y a rien', type: 'texte', vide: d, valeur: p.empty, ecrire: poser('empty') });
const icone = (p: Record<string, any>): Reglage => ({ cle: 'icon', label: 'Icône', type: 'choix', vide: 'Sans icône', valeur: p.icon ?? null, options: avecActuel(ICONES_DE_BLOC, p.icon, String(p.icon)), ecrire: poser('icon') });

/** Présentations d'un champ selon sa nature : le type du composant, ses attributs. */
function presentation(type: string, p: Record<string, any>, champ: ChampObjet | undefined): Reglage[] {
  const choix: Record<string, Option[]> = {
    enum: [{ valeur: 'field', libelle: 'Une liste à dérouler' }, { valeur: 'radio', libelle: 'Des choix l\'un sous l\'autre' }, { valeur: 'radio inline', libelle: 'Des choix sur une ligne' }, { valeur: 'segmented', libelle: 'Des boutons accolés' }],
    boolean: [{ valeur: 'switch', libelle: 'Un interrupteur' }, { valeur: 'checkbox', libelle: 'Une case à cocher' }],
  };
  const options = choix[champ?.type ?? ''];
  if (!options) return [];
  const defaut = champ!.type === 'boolean' ? 'switch' : 'field';
  const valeur = type === 'radio' && vrai(p.inline) ? 'radio inline' : ['field', 'select', 'input'].includes(type) ? defaut : type;
  return [{
    cle: 'presentation', label: 'Se présente comme', type: 'choix', valeur, options: avecActuel(options, valeur, 'Une présentation choisie par l\'assistant'),
    ecrire: (v: string) => {
      const [nouveau, enLigne] = v.split(' ');
      // Une aide et un exemple n'ont de place que dans un champ ordinaire ; un choix en boutons ne les montrerait pas.
      return { type: v === defaut ? 'field' : nouveau!, changements: { inline: enLigne ? true : null, placeholder: null, rows: null } };
    },
  }];
}

function duChamp(f: Fiche, type: string, p: Record<string, any>, r: ReglagesEcran | undefined): Reglage[] {
  const chemin = String(p.bind);
  const champ = r?.objets.find((o) => o.nom === nomLocal(f.entite, f.module))?.champs.find((x) => x.chemin === chemin);
  const texte = champ && ['text', 'integer', 'decimal', 'amount'].includes(champ.type);
  return [
    ...presentation(type, p, champ),
    { cle: 'hint', label: 'Aide sous le champ', type: 'zone', vide: 'Celle de l\'objet', valeur: p.hint, ecrire: poser('hint') },
    ...(texte && type === 'field' ? [{ cle: 'placeholder', label: 'Exemple dans le champ vide', type: 'texte' as const, vide: 'Aucun', valeur: p.placeholder, ecrire: poser('placeholder') }] : []),
    ...(champ?.long && type === 'field' ? [{ cle: 'rows', label: 'Hauteur, en lignes', type: 'nombre' as const, vide: '3', valeur: p.rows, ecrire: (v: number | null) => (v !== null && (v < 1 || v > 20 || !Number.isInteger(v)) ? { erreur: 'de 1 à 20 lignes' } : { changements: { rows: v } }) }] : []),
  ];
}

function duBouton(p: Record<string, any>): Reglage[] {
  const APPARENCES = ['primary', 'danger', 'ghost', 'secondary'];
  const valeur = APPARENCES.find((x) => vrai(p[x]) && x !== 'secondary') ?? 'ordinaire';
  return [
    { cle: 'apparence', label: 'Apparence', type: 'choix', valeur, options: [{ valeur: 'primary', libelle: 'Principal, en couleur' }, { valeur: 'ordinaire', libelle: 'Ordinaire' }, { valeur: 'ghost', libelle: 'Discret' }, { valeur: 'danger', libelle: 'À manier avec prudence' }], ecrire: (v) => ({ changements: { ...Object.fromEntries(APPARENCES.map((x) => [x, null])), ...(v === 'ordinaire' ? {} : { [v]: true }) } }) },
    icone(p),
  ];
}

/** Tris possibles d'une liste : chaque champ dans les deux sens. */
const trisDe = (champs: { chemin: string; label: string }[]): Option[] => champs.flatMap((c) => [{ valeur: c.chemin, libelle: `${c.label}, croissant` }, { valeur: `-${c.chemin}`, libelle: `${c.label}, décroissant` }]);
const simple = (c: ChampObjet) => !c.long && !['image', 'file', 'json'].includes(c.type);

function duTableau(p: Record<string, any>, o: ObjetDuModule | null, type: string): Reglage[] {
  if (p.relation !== undefined) return [vide(p, 'Aucune ligne')];
  if (!o) return [vide(p)];
  const formulaires = o.ecrans.filter((e) => ['form', 'masterDetail'].includes(e.forme)).map((e) => ({ valeur: e.id, libelle: e.titre }));
  const tris = trisDe(o.champs.filter(simple));
  const tri = liste<string>(p.sort);
  const textes = o.champs.filter((c) => c.type === 'text').map((c) => ({ valeur: c.chemin, libelle: c.label }));
  const recherche = liste<string>(p.search);
  const garder = (options: Option[], chemins: string[]) => [...options, ...chemins.filter((x) => !options.some((y) => y.valeur === x)).map((x) => ({ valeur: x, libelle: x }))];
  return [
    ...filtre(o, p, 'Toutes celles que la personne peut lire'),
    ...(vrai(p.selectable) || (!formulaires.length && !p.screen) ? [] : [{ cle: 'screen', label: 'Une ligne ouvre', type: 'choix' as const, vide: 'Rien', valeur: p.screen ?? null, options: avecActuel(formulaires, p.screen, String(p.screen)), ecrire: (v: string | null) => ({ changements: { screen: v, ...(v ? {} : { open: null }) } }) }]),
    { cle: 'sort', label: 'Triée par', type: 'choix', vide: 'Aucun tri', valeur: tri.length === 1 ? tri[0] : tri.length ? tri.join(' ') : null, options: tri.length > 1 ? [{ valeur: tri.join(' '), libelle: 'Plusieurs champs' }, ...tris] : avecActuel(tris, tri[0], tri[0] ?? ''), aide: tri.length > 1 ? 'Choisir un tri remplace les autres.' : undefined, ecrire: (v) => ({ changements: { sort: v === null ? null : v === tri.join(' ') ? tri : [v] } }) },
    ...(type === 'table' && textes.length ? [{ cle: 'search', label: 'Recherche dans', type: 'etiquettes' as const, vide: 'Pas de recherche', ajouter: 'Ajouter un champ…', valeur: recherche, options: garder(textes, recherche), ecrire: (v: string[]) => ({ changements: { search: v.length ? v : null } }) }] : []),
    vide(p),
    ...(type === 'table' ? [{ cle: 'paged', label: 'Page par page', type: 'bascule' as const, valeur: vrai(p.paged), ecrire: basculer('paged') }] : []),
  ];
}

/** Indicateur, graphique ou répartition : l'objet compté, la mesure, ce qui la répartit. */
function duCompte(type: string, p: Record<string, any>, o: ObjetDuModule | null, r: ReglagesEcran | undefined): Reglage[] {
  if (!o || p.source !== undefined) return [...(type === 'kpi' ? [icone(p)] : []), ...(type === 'kpi' ? [] : [vide(p, 'Aucune donnée')])];
  const mesures = liste<string>(p.measure);
  const groupes = liste<string>(p.group);
  // Un tableau garde ses mesures en liste, et ses titres de colonnes ne valent plus quand elles changent.
  const enListe = type === 'table';
  const suite = { ...(p.columns !== undefined ? { columns: null } : {}), sort: null };
  const groupable = groupesDe(o);
  const ecrireGroupes = (g: string[]): Changement => ({ changements: { group: enListe || g.length > 1 ? g : g[0], ...suite, ...(g.length > 1 && type === 'chart' ? { limit: null } : {}) } });
  const objets = (r?.objets ?? []).filter((x) => type === 'kpi' || groupeDOffice(x)).map((x) => ({ valeur: x.nom, libelle: x.pluriel }));
  return [
    { cle: 'entity', label: 'Ce qu\'on compte', type: 'choix', valeur: o.nom, options: objets, aide: 'Changer d\'objet reprend les réglages du compte à zéro.', ecrire: (v) => {
      const autre = r!.objets.find((x) => x.nom === v)!;
      return { changements: { entity: v, filter: null, filters: null, measure: enListe ? ['count'] : 'count', ...(type === 'kpi' ? {} : { group: enListe ? [groupeDOffice(autre)] : groupeDOffice(autre), ...suite }) } };
    } },
    ...(mesures.length > 1 ? [] : [{ cle: 'measure', label: 'Calcul', type: 'choix' as const, valeur: mesures[0] ?? 'count', options: avecActuel(mesuresDe(o), mesures[0], mesures[0] ?? ''), ecrire: (v: string) => ({ changements: { measure: enListe ? [v] : v, ...suite } }) }]),
    ...(type === 'kpi' ? [] : [
      { cle: 'group', label: 'Réparti par', type: 'choix' as const, valeur: groupes[0] ?? null, options: avecActuel(groupable, groupes[0], groupes[0] ?? ''), ecrire: (v: string) => ecrireGroupes([v, ...groupes.slice(1).filter((x) => x !== v)]) },
      ...(p.kind === 'pie' || groupable.length < 2 ? [] : [{ cle: 'group2', label: 'Puis par', type: 'choix' as const, vide: 'Rien d\'autre', valeur: groupes[1] ?? null, options: avecActuel(groupable.filter((x) => x.valeur !== groupes[0]), groupes[1], groupes[1] ?? ''), ecrire: (v: string | null) => ecrireGroupes(v === null ? groupes.slice(0, 1) : [groupes[0]!, v]) }]),
    ]),
    ...filtre(o, p, 'Toutes'),
    ...(type === 'kpi' ? [icone(p)] : []),
    ...(type === 'chart' ? [
      { cle: 'kind', label: 'Dessin', type: 'choix' as const, valeur: p.kind ?? 'bar', options: groupes.length > 1 ? DESSINS.filter((x) => x.valeur !== 'pie') : DESSINS, ecrire: (v: string) => ({ changements: { kind: v, ...(v === 'bar' ? {} : { horizontal: null, stacked: null }) } }) },
      ...(!p.kind || p.kind === 'bar' ? [{ cle: 'horizontal', label: 'Barres couchées', type: 'bascule' as const, valeur: vrai(p.horizontal), aide: 'Pour des noms longs.', ecrire: basculer('horizontal') }] : []),
      ...((!p.kind || p.kind === 'bar') && groupes.length > 1 ? [{ cle: 'stacked', label: 'Barres empilées', type: 'bascule' as const, valeur: vrai(p.stacked), ecrire: basculer('stacked') }] : []),
      { cle: 'values', label: 'Valeurs écrites sur le dessin', type: 'bascule' as const, valeur: vrai(p.values), ecrire: basculer('values') },
    ] : []),
    ...(type !== 'kpi' && groupes.length < 2 ? [{ cle: 'limit', label: 'Seulement les plus grands', type: 'nombre' as const, vide: 'Tous', valeur: p.limit, aide: 'Par exemple 5, pour les cinq premiers.', ecrire: (v: number | null) => {
      if (v !== null && (!Number.isInteger(v) || v < 1 || v > 500)) return { erreur: 'de 1 à 500' };
      return { changements: { limit: v, sort: v === null ? null : [`-${mesures[0] ?? 'count'}`] } };
    } }] : []),
    ...(type === 'kpi' ? [] : [vide(p, 'Aucune donnée')]),
  ];
}

function duCalendrier(p: Record<string, any>, o: ObjetDuModule | null): Reglage[] {
  if (!o) return [vide(p)];
  const type = (chemin: unknown) => o.champs.find((c) => c.chemin === chemin)?.type;
  const dates = o.champs.filter((c) => o.dates.includes(c.chemin)).map((c) => ({ valeur: c.chemin, libelle: c.label }));
  const champs = (types: string[]) => o.champs.filter((c) => types.includes(c.type)).map((c) => ({ valeur: c.chemin, libelle: c.label }));
  const formulaires = o.ecrans.filter((e) => e.forme === 'form').map((e) => ({ valeur: e.id, libelle: e.titre }));
  const textes = o.champs.filter(simple).map((c) => ({ valeur: c.chemin, libelle: c.label }));
  const ecrits = liste<string>(p.bind);
  const choix = (cle: string, label: string, options: Option[], rien: string): Reglage[] => (options.length || p[cle] ? [{ cle, label, type: 'choix', vide: rien, valeur: p[cle] ?? null, options: avecActuel(options, p[cle], String(p[cle])), ecrire: poser(cle) }] : []);
  return [
    { cle: 'from', label: 'Commence le', type: 'choix', valeur: p.from, options: avecActuel(dates, p.from, String(p.from)), ecrire: (v) => ({ changements: { from: v, ...(p.to !== undefined && (v === p.to || type(v) !== type(p.to)) ? { to: null } : {}) } }) },
    ...choix('to', 'Finit le', dates.filter((x) => x.valeur !== p.from && type(x.valeur) === type(p.from)), 'Le jour même'),
    { cle: 'bind', label: 'Texte de chaque élément', type: 'etiquettes', valeur: ecrits, vide: 'Le nom du dossier', ajouter: 'Ajouter un champ…', aide: 'Trois au plus.', options: [...textes, ...ecrits.filter((x) => !textes.some((y) => y.valeur === x)).map((x) => ({ valeur: x, libelle: x }))], ecrire: (v: string[]) => (v.length > 3 ? { erreur: 'trois champs au plus : retirez-en un d\'abord' } : { changements: { bind: v.length ? (v.length === 1 ? v[0] : v) : null } }) },
    ...choix('color', 'Couleur selon', champs(['enum']), 'Une seule couleur'),
    ...choix('lane', 'Une ligne par', champs(['relation', 'reference', 'enum']), 'Pas de lignes : un calendrier'),
    ...filtre(o, p, 'Tous ceux que la personne peut lire'),
    ...choix('screen', 'Un élément ouvre', formulaires, 'Rien'),
    { cle: 'view', label: 'S\'ouvre sur', type: 'choix', valeur: p.view ?? 'month', options: [{ valeur: 'month', libelle: 'Le mois' }, { valeur: 'week', libelle: 'La semaine' }, { valeur: 'list', libelle: 'La liste' }], ecrire: poser('view') },
    vide(p, 'Rien sur la période'),
  ];
}

const TONS: Option[] = [{ valeur: 'info', libelle: 'Information' }, { valeur: 'success', libelle: 'Bonne nouvelle' }, { valeur: 'warning', libelle: 'Attention' }, { valeur: 'error', libelle: 'Problème' }];

/** Réglages d'un composant, en plus de son libellé, de sa place, de ses colonnes et de qui le voit. */
export function reglagesDe(f: Fiche, c: Composant, r: ReglagesEcran | undefined): Reglage[] {
  const type = typeDe(c);
  const p = c.attendu[type] ?? {};
  const o = objetDuComposant(f, c, r);
  if (typeof p.bind === 'string' && ['field', 'input', 'select', 'radio', 'segmented', 'checkbox', 'switch'].includes(type)) return duChamp(f, type, p, r);
  if (type === 'button') return duBouton(p);
  if (type === 'kpi' || type === 'chart' || (type === 'table' && p.measure !== undefined)) return p.value !== undefined ? [icone(p)] : duCompte(type, p, o, r);
  if ((type === 'table' || type === 'list') && p.bind !== undefined) return duTableau(p, o, type);
  if (type === 'calendar') return duCalendrier(p, o);
  if (type === 'alert' && (p.content === undefined || typeof p.content === 'string')) {
    return [{ cle: 'content', label: 'Message', type: 'zone', valeur: p.content, vide: 'Aucun', ecrire: poser('content') }, { cle: 'variant', label: 'Ton', type: 'choix', valeur: p.variant ?? 'info', options: avecActuel(TONS, p.variant, String(p.variant)), ecrire: poser('variant') }];
  }
  if (type === 'step') return [{ cle: 'description', label: 'Phrase sous le nom', type: 'zone', vide: 'Aucune', valeur: p.description, ecrire: poser('description') }];
  if (['card', 'accordion', 'heading'].includes(type)) {
    const boutons = composantsDansUnEmplacement(f, c);
    return [
      { cle: 'subtitle', label: 'Phrase sous le titre', type: 'zone', vide: 'Aucune', valeur: p.subtitle, ecrire: poser('subtitle') },
      ...(type === 'heading' || boutons ? [] : [
        { cle: 'repliable', label: 'Se replie', type: 'bascule' as const, valeur: type === 'accordion', aide: 'Pour ce qu\'on lit rarement.', ecrire: (v: boolean) => ({ type: v ? 'accordion' : 'card', changements: { open: null } }) },
        ...(type === 'accordion' ? [{ cle: 'open', label: 'Ouverte d\'abord', type: 'bascule' as const, valeur: vrai(p.open), ecrire: basculer('open') }] : []),
      ]),
    ];
  }
  return [];
}
/** Une section qui porte des boutons en tête ou en pied n'a pas la même place pour eux une fois repliable. */
const composantsDansUnEmplacement = (f: Fiche, c: Composant) => (f.composants ?? []).some((x: Composant) => x.pointeur.startsWith(`${c.pointeur}/${typeDe(c)}/slots/`));

// ---- Champs sur une, deux ou trois colonnes --------------------------------------------------------------------------

const listeQuiPorte = (p: string) => p.slice(0, p.lastIndexOf('/'));
export interface Colonnage { valeur: number; grille: Composant | null; champs: Composant[] }
/**
 * Sur combien de colonnes les champs d'un bloc sont rangés, ou null quand sa mise en page est plus riche que cela
 * (plusieurs grilles, des rangées) : on ne la défait pas.
 */
export function colonnageDe(f: Fiche, c: Composant, natureDe: (c: Composant) => string): Colonnage | null {
  const tous: Composant[] = f.composants ?? [];
  const directs = tous.filter((x) => listeQuiPorte(x.pointeur) === `${c.pointeur}/${typeDe(c)}/content`);
  const grilles = directs.filter((x) => typeDe(x) === 'columns');
  if (grilles.length === 1) {
    const g = grilles[0]!;
    const dedans = tous.filter((x) => listeQuiPorte(x.pointeur) === `${g.pointeur}/columns/content`);
    return dedans.length && dedans.every((x) => natureDe(x) === 'champ') ? { valeur: Number(g.attendu.columns.cols ?? 2), grille: g, champs: dedans } : null;
  }
  if (grilles.length) return null;
  const champs = directs.filter((x) => natureDe(x) === 'champ');
  const suivis = champs.every((x, i) => i === 0 || Number(x.pointeur.split('/').at(-1)) === Number(champs[i - 1]!.pointeur.split('/').at(-1)) + 1);
  return champs.length > 1 && suivis ? { valeur: 1, grille: null, champs } : null;
}
const lisible = (f: Fiche) => ({ module: f.module, nom: f.nom, composants: (f.composants ?? []) as Composant[] });
/** Vrai si les champs d'un bloc ont des largeurs différentes, qu'on peut remettre d'accord d'un geste. */
export const peutToutRanger = (f: Fiche, c: Composant): boolean => champsMelanges(lisible(f), c.pointeur);
/** Range les champs d'un bloc sur `cols` colonnes : la grille qui est là, ou une nouvelle qui les reprend. */
export function surColonnage(f: Fiche, c: Composant, cols: number, natureDe: (c: Composant) => string): AvecChoix {
  const x = colonnageDe(f, c, natureDe);
  // Des rangées de largeurs différentes : tous les champs reviennent dans une seule.
  if (!x && peutToutRanger(f, c)) { const r: any = rangerLesChamps(lisible(f), c.pointeur, cols); return r.operations ? { operations: r.operations } : { erreur: r.refus }; }
  const base = { module: f.module, ecran: f.nom };
  if (!x) return { erreur: 'la mise en page de ce bloc a changé : relisez-la, puis recommencez' };
  if (x.grille) return { op: 'modifierComposant', ...base, composant: x.grille.pointeur, attendu: x.grille.attendu, changements: { cols } };
  return {
    operations: [
      ...[...x.champs].reverse().map((k) => ({ op: 'retirerComposant', ...base, composant: k.pointeur, attendu: k.attendu })),
      { op: 'ajouterComposant', ...base, parent: c.pointeur, parentAttendu: c.attendu, position: Number(x.champs[0]!.pointeur.split('/').at(-1)), composant: { columns: { cols, content: x.champs.map((k) => k.attendu) } } },
    ],
  };
}

// ---- Copie d'un bloc -------------------------------------------------------------------------------------------------

/** Nœud complet d'un composant, refait depuis la fiche ; null s'il porte un contenu que la fiche ne montre pas. */
export function noeudComplet(f: Fiche, c: Composant): Record<string, any> | null {
  const tous: Composant[] = f.composants ?? [];
  const type = typeDe(c);
  const corps = structuredClone(c.attendu[type] ?? {});
  const enfants = (base: string) => {
    const l = tous.filter((x) => listeQuiPorte(x.pointeur) === base);
    if (!l.length) return undefined;
    const n = l.map((x) => noeudComplet(f, x));
    return l.length === l[0]!.freres && n.every(Boolean) ? n : null;
  };
  const dedans = enfants(`${c.pointeur}/${type}/content`);
  if (dedans === null) return null;
  if (dedans) corps.content = dedans; else if (c.conteneur) corps.content = [];
  const emplacements = new Set(tous.filter((x) => x.pointeur.startsWith(`${c.pointeur}/${type}/slots/`)).map((x) => x.pointeur.slice(`${c.pointeur}/${type}/slots/`.length).split('/')[0]!));
  for (const s of emplacements) {
    const n = enfants(`${c.pointeur}/${type}/slots/${s}`);
    if (!n) return null;
    (corps.slots ??= {})[s] = n;
  }
  return { [type]: corps };
}
/** Un bloc se copie s'il montre des données : copier un champ ou un bouton ne ferait que le répéter. */
export function peutSeCopier(f: Fiche, c: Composant, natureDe: (c: Composant) => string): boolean {
  const montre = (x: Composant) => { const p = x.attendu[typeDe(x)] ?? {}; return ['kpi', 'chart', 'table', 'list', 'calendar'].includes(typeDe(x)) && ['entity', 'bind', 'measure', 'from'].some((k) => p[k] !== undefined) && p.relation === undefined && (typeDe(x) !== 'calendar' || f.modele === 'dashboard'); };
  if (montre(c)) return true;
  if (natureDe(c) !== 'section') return false;
  const dedans = ((f.composants ?? []) as Composant[]).filter((x) => x.pointeur.startsWith(`${c.pointeur}/`));
  return dedans.some(montre) && dedans.every((x) => montre(x) || ['columns', 'row', 'col', 'stack'].includes(typeDe(x))) && noeudComplet(f, c) !== null;
}
/** Copie posée juste après l'original : son titre le dit, et chaque identifiant est le sien. */
export function copierBloc(f: Fiche, c: Composant): AvecChoix {
  const noeud = noeudComplet(f, c);
  if (!noeud) return { erreur: 'ce bloc porte un contenu qui ne se copie pas ici' };
  const pris = new Set(((f.composants ?? []) as Composant[]).map((x) => x.attendu[typeDe(x)]?.id).filter(Boolean).map(String));
  const renommer = (n: any): void => {
    if (Array.isArray(n)) { n.forEach(renommer); return; }
    if (!n || typeof n !== 'object') return;
    const corps = Object.values(n)[0] as any;
    if (corps?.id) { let i = 2; while (pris.has(`${corps.id}-${i}`)) i += 1; corps.id = `${corps.id}-${i}`; pris.add(corps.id); }
    renommer(corps?.content);
    for (const s of Object.values(corps?.slots ?? {})) renommer(s);
  };
  renommer(noeud);
  const corps = Object.values(noeud)[0] as any;
  if (c.cleLibelle && corps[c.cleLibelle]) corps[c.cleLibelle] = `${corps[c.cleLibelle]} (copie)`;
  const s = c.pointeur.split('/');
  const position = Number(s.at(-1)) + 1;
  const emplacement = s.at(-3) === 'slots' ? s.at(-2) : undefined;
  const parent = s.length === 3 ? '' : s.slice(0, emplacement ? -4 : -3).join('/');
  const parentAttendu = ((f.composants ?? []) as Composant[]).find((x) => x.pointeur === parent)?.attendu;
  return {
    operations: [{ op: 'ajouterComposant', module: f.module, ecran: f.nom, composant: noeud, position, ...(parent ? { parent, parentAttendu } : {}), ...(emplacement ? { slot: emplacement } : {}) }],
    choisir: `${listeQuiPorte(c.pointeur)}/${position}`,
  };
}
