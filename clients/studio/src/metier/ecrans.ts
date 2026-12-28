// Écrans d'une application, côté calcul : ce que dit un composant, et l'opération de chaque geste du plan
// (docs/conception-ecrans-scenarios.md, section 5). Le plan et les places viennent de src/studio/plan-ecran.js.
// Aucun accès à la page ni au réseau.
import { blocDe, deplacerDUnCran, natureDe, placeDe, placer, placerNouveau, planDeLEcran, recoit, typeDe } from '../../../../src/studio/plan-ecran.js';
import { agencer, elargir } from '../../../../src/studio/agencement-ecran.js';
import type { Construite } from '../api/saisies';
import type { Element, Fiche, Operation } from '../api/types';
import type { Option } from '../atelier/champs';
import { nomEnTirets } from './noms';
import { groupeDOffice, groupesDe, type ObjetDuModule } from './reglages-ecran';

export { blocDe, deplacerDUnCran, natureDe, planDeLEcran, recoit, typeDe };
export interface Composant { pointeur: string; freres: number; attendu: Record<string, any>; cleLibelle?: string; colonnes?: string[]; liste?: { entite: string; ouvre?: boolean }; libelleDomaine?: string; conteneur?: boolean }

const liste = <T,>(x: T | T[] | undefined | null): T[] => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
export const elementEcran = (f: Fiche | Element): Element => ({ sorte: 'ecran', module: f.module, fonctionnalite: f.fonctionnalite, nom: f.nom }) as Element;
export const composantsDe = (f?: Fiche): Composant[] => f?.composants ?? [];
export const trouver = (f: Fiche | undefined, p: string | null | undefined): Composant | null => composantsDe(f).find((x) => x.pointeur === p) ?? null;
export const proprietes = (c: Composant): Record<string, any> => c.attendu[typeDe(c)!] ?? {};

export const MODELES: Record<string, string> = { list: 'Liste', form: 'Formulaire', masterDetail: 'Liste et fiche', dashboard: 'Tableau de bord', wizard: 'Assistant de saisie', calendar: 'Calendrier' };

/** Types de composants dits à l'analyste (les autres gardent leur nom). */
const TYPES: Record<string, string> = {
  field: 'Champ', button: 'Bouton', card: 'Section', tab: 'Onglet', heading: 'En-tête', table: 'Tableau', list: 'Tableau', section: 'Section', accordion: 'Section repliable', modal: 'Fenêtre', drawer: 'Panneau', step: 'Étape', badge: 'Pastille',
  text: 'Texte', note: 'Note', alert: 'Alerte', kpi: 'Indicateur', chart: 'Graphique', calendar: 'Calendrier', stepper: 'Avancement', toolbar: 'Barre d\'outils', search: 'Recherche', filters: 'Filtres', timeline: 'Historique', breadcrumb: 'Fil d\'Ariane',
  input: 'Champ', select: 'Choix dans une liste', radio: 'Choix en boutons', segmented: 'Choix en boutons', checkbox: 'Case à cocher', switch: 'Interrupteur', dropdown: 'Menu d\'actions', progress: 'Barre d\'avancement', toast: 'Message bref', empty: 'Message quand il n\'y a rien',
  avatar: 'Photo ou initiales', icon: 'Icône', layout: 'Mise en page', sidebar: 'Colonne de côté', nav: 'Navigation', placeholder: 'Emplacement réservé', specs: 'Tableau de notes', device: 'Cadre d\'appareil', flow: 'Schéma de parcours', marker: 'Repère', states: 'États', state: 'État',
};
/** Nom du texte d'un composant, selon la clé qui le porte (jamais la clé elle-même). */
export const NOM_DU_LIBELLE: Record<string, string> = { label: 'Libellé', title: 'Titre', content: 'Texte affiché', text: 'Texte affiché', placeholder: 'Texte d\'aide' };

/** Nature et texte d'un composant : son libellé écrit, ou celui de l'objet pour un champ. */
export function libelleDe(c: Composant): { type: string; texte: string | null } {
  const type = typeDe(c)!;
  const p = proprietes(c);
  const ecrit = [c.cleLibelle && p[c.cleLibelle], p.title, p.label].find((x) => typeof x === 'string' && x) ?? null;
  const lien = liste(p.bind)[0];
  const colonnes = ['table', 'list'].includes(type) && !ecrit && c.colonnes ? c.colonnes.slice(0, 3).join(', ') : null;
  return { type: TYPES[type] ?? 'Composant propre au projet', texte: ecrit ?? c.libelleDomaine ?? colonnes ?? (typeof lien === 'string' ? lien : null) ?? (typeof p.content === 'string' ? p.content : null) };
}
export const sujetDe = (c: Composant): string => { const l = libelleDe(c); return `${l.type}${l.texte ? ` « ${l.texte} »` : ''}`; };

/** Pourquoi un composant du plan n'est pas dans le rendu de la personne choisie. */
export function raisonAbsent(f: Fiche, c: Composant): string {
  const chaine = composantsDe(f).filter((x) => x === c || c.pointeur.startsWith(`${x.pointeur}/`)).map(proprietes);
  if (typeDe(c) === 'breadcrumb') return 'Remplacé par le fil d\'Ariane de l\'application.';
  const causes = [chaine.some((x) => x.roles) ? 'il est réservé à certains rôles' : '', chaine.some((x) => x.when) ? 'sa condition n\'est pas remplie' : ''].filter(Boolean);
  if (causes.length) return `Pas montré à cette personne : ${causes.join(', ou ')}.`;
  if (natureDe(c) === 'bouton') return 'Pas montré ici : ce bouton n\'est offert qu\'à qui peut agir, au bon moment.';
  return 'Pas montré ici : cette personne n\'a pas de quoi le remplir, ou pas le droit de le lire.';
}

/** Ce qui restreint un composant : ses rôles, sa condition. */
export function marquesDe(f: Fiche, c: Composant): string[] {
  const p = proprietes(c);
  const roles = liste<string>(p.roles).map((r) => (f.rolesModule ?? []).find((x: any) => x.nom === r)?.label ?? r);
  const regle = typeof p.when === 'string' ? (f.reglesCondition ?? []).find((r: any) => r.nom === p.when)?.label ?? p.when : 'condition écrite par l\'assistant';
  return [...(roles.length ? [`Rôles : ${roles.join(', ')}`] : []), ...(p.when !== undefined ? [/^quand /i.test(regle) ? regle : `Si : ${regle}`] : [])];
}

// ---- Gestes sur un composant ----------------------------------------------------------------------------------------

const CHANGE = { erreur: 'ce composant a changé depuis l\'ouverture de l\'écran : relisez-le, puis recommencez' };
/** Opération, et le composant à choisir ensuite (`null` : aucun ; absent : le même). */
export type AvecChoix = Construite & { choisir?: string | null };
const base = (f: Fiche) => ({ module: f.module, ecran: f.nom });

function deplacement(f: Fiche, c: Composant, p: any): AvecChoix {
  if (!p || p.surPlace) return { erreur: 'ce composant est déjà à cette place' };
  if (p.refus) return { erreur: p.refus };
  return {
    operations: [{ op: 'deplacerComposant', ...base(f), composant: c.pointeur, attendu: c.attendu, ...(p.parent ? { parent: p.parent, parentAttendu: trouver(f, p.parent)?.attendu } : {}), ...(p.slot ? { slot: p.slot } : {}), position: p.position }],
    choisir: p.pointeur,
  };
}

export type Geste =
  | { geste: 'libelle'; valeur: string | null }
  | { geste: 'when'; valeur: string | { etat: string } | null }
  | { geste: 'roles'; valeur: string[] }
  | { geste: 'monter' | 'descendre' | 'retirer' }
  | { geste: 'ranger'; valeur: string }
  | { geste: 'placer'; cible: string; typeCible: string; ou: string }
  | { geste: 'colonne'; chemin: string; sens: 'monter' | 'descendre' }
  | { geste: 'colonneRetirer' | 'colonneAjouter'; chemin: string }
  | { geste: 'filtre'; chemin: string; valeur: boolean }
  | { geste: 'ecran'; valeur: string | null }
  | { geste: 'ouverture'; valeur: string | null }
  | { geste: 'reglage'; changements: Record<string, unknown>; type?: string };

/**
 * Geste sur un composant, construit sur la fiche que la page tient quand la saisie part : le composant est retrouvé par
 * sa place et son type est contrôlé ; sinon le geste est refusé sur place.
 */
export function surComposant(f: Fiche | undefined, pointeur: string, type: string, g: Geste): AvecChoix {
  const c = trouver(f, pointeur);
  if (!f || !c || typeDe(c) !== type) return CHANGE;
  const p = proprietes(c);
  const modifier = (changements: Record<string, unknown>): Operation => ({ op: 'modifierComposant', ...base(f), composant: pointeur, attendu: c.attendu, changements });
  const colonnes = liste<string>(p.bind);
  switch (g.geste) {
    case 'libelle': return c.cleLibelle ? modifier({ [c.cleLibelle]: g.valeur }) : { erreur: 'ce composant n\'a pas de libellé' };
    case 'when': {
      if (g.valeur === null || typeof g.valeur === 'string') return modifier({ when: g.valeur });
      const { etat } = g.valeur;
      const x = (f.ajouts?.etats ?? []).find((y: any) => y.label === etat);
      if (!x) return { erreur: 'cet état n\'existe plus' };
      if (x.regle) return modifier({ when: x.regle });
      return { operations: [{ op: 'ajouterRegle', module: f.module, fonctionnalite: f.fonctionnalite, regle: x.nom, definition: x.definition }, modifier({ when: x.nom })] };
    }
    case 'roles': return modifier({ roles: g.valeur.length ? g.valeur : null });
    case 'monter': case 'descendre': {
      const place = deplacerDUnCran(composantsDe(f), pointeur, g.geste);
      return place ? deplacement(f, c, place) : { erreur: 'ce composant est déjà à cette extrémité' };
    }
    case 'ranger': return deplacement(f, c, placer(composantsDe(f), pointeur, g.valeur, 'fin'));
    case 'placer': return typeDe(trouver(f, g.cible)) === g.typeCible ? deplacement(f, c, placer(composantsDe(f), pointeur, g.cible, g.ou)) : CHANGE;
    case 'retirer': {
      // Le dernier onglet part avec son groupe : un groupe sans onglet ne montrerait rien.
      const vise = (type === 'tab' && c.freres === 1 && trouver(f, placeDe(pointeur).parent)) || c;
      return { operations: [{ op: 'retirerComposant', ...base(f), composant: vise.pointeur, attendu: vise.attendu }], choisir: null };
    }
    case 'colonne': {
      const i = colonnes.indexOf(g.chemin);
      const j = i + (g.sens === 'monter' ? -1 : 1);
      if (i < 0) return CHANGE;
      if (j < 0 || j >= colonnes.length) return { erreur: 'cette colonne est déjà à cette extrémité' };
      const suite = [...colonnes];
      [suite[i], suite[j]] = [suite[j], suite[i]];
      return modifier({ bind: suite });
    }
    case 'colonneRetirer': return colonnes.length < 2 ? { erreur: 'un tableau garde au moins une colonne' } : modifier({ bind: colonnes.filter((x) => x !== g.chemin) });
    case 'colonneAjouter': return colonnes.includes(g.chemin) ? { erreur: 'cette colonne y est déjà' } : modifier({ bind: [...colonnes, g.chemin] });
    case 'filtre': {
      const filtres = liste<string>(p.filters).filter((x) => x !== g.chemin);
      if (g.valeur) filtres.push(g.chemin);
      return modifier({ filters: filtres.length ? filtres : null });
    }
    case 'ecran': return modifier({ screen: g.valeur });
    case 'ouverture': return modifier({ open: g.valeur });
    // Un réglage qui dit déjà ce qui est écrit ne garde que ce qui change.
    case 'reglage': return { ...modifier(Object.fromEntries(Object.entries(g.changements).filter(([k, v]) => v !== null || p[k] !== undefined))), ...(g.type && g.type !== type ? { type: g.type } : {}) };
  }
}
/** Un bouton ordinaire (ni étape d'un cycle, ni enregistrer, exporter…) peut ouvrir un écran. */
export const peutOuvrir = (c: Composant) => { const p = proprietes(c); return typeDe(c) === 'button' && p.transition === undefined && [undefined, 'create'].includes(p.operation); };

/** Blocs où un composant peut être rangé. */
export function rangements(f: Fiche, c: Composant): Option[] {
  const tous = composantsDe(f);
  const nature = natureDe(c);
  if (['onglet', 'etape'].includes(nature)) return [];
  const ici = blocDe(tous, c.pointeur);
  const blocs = planDeLEcran(tous).filter((x: any) => x.c && recoit(x.c) && (x.pointeur === ici || (!(placer(tous, c.pointeur, x.pointeur, 'fin') as any).refus && !x.pointeur.startsWith(`${c.pointeur}/`) && x.pointeur !== c.pointeur && !(nature === 'section' && x.nature === 'section')))) as { c: Composant; pointeur: string; niveau: number }[];
  return [...(ici === '' || nature !== 'champ' ? [{ valeur: '', libelle: 'L\'écran, hors d\'un bloc' }] : []), ...blocs.map((x) => ({ valeur: x.pointeur, libelle: `${'  '.repeat(x.niveau)}${sujetDe(x.c)}` }))];
}

/** « Affiché » : quand l'état est…, ou une condition nommée du module. */
export function optionsAffichage(f: Fiche): Option[] {
  const etats: any[] = f.ajouts?.etats ?? [];
  const deja = new Set(etats.map((x) => x.regle).filter(Boolean));
  return [...etats.map((x) => ({ valeur: x.regle ?? { etat: x.label }, libelle: x.label })), ...(f.reglesCondition ?? []).filter((r: any) => !deja.has(r.nom)).map((r: any) => ({ valeur: r.nom, libelle: r.label }))];
}

// ---- Ajouts ---------------------------------------------------------------------------------------------------------

export type SorteAjout = 'champ' | 'section' | 'onglet' | 'etape' | 'tableau' | 'delais' | 'bouton' | 'chiffre' | 'graphique' | 'repartition' | 'liste' | 'message';
export interface Ajout { sorte: SorteAjout; chemins: string[]; libelle: string; titre: string; rang: number; objet: string | null }
/** Ajouts qui comptent ou montrent un objet du module, au choix. */
export const SUR_UN_OBJET: SorteAjout[] = ['chiffre', 'graphique', 'repartition', 'liste'];

/** Champs offerts à l'ajout : ceux que l'écran ne montre pas encore d'abord. S'il n'en manque qu'un, c'est lui. */
export function champsAAjouter(f: Fiche): { options: Option[]; seul: string | null } {
  const montres = new Set(composantsDe(f).flatMap((c) => liste<string>(proprietes(c).bind)));
  const tous: { chemin: string; label: string }[] = f.chemins ?? [];
  const manquants = tous.filter((x) => !montres.has(x.chemin));
  const directs = manquants.filter((x) => !x.chemin.includes('.'));
  return {
    options: [...manquants, ...tous.filter((x) => montres.has(x.chemin))].map((x) => ({ valeur: x.chemin, libelle: x.label, ...(montres.has(x.chemin) ? { detail: 'Déjà à l\'écran' } : {}) })),
    seul: directs.length === 1 ? directs[0]!.chemin : null,
  };
}
/** Ce qu'on peut ajouter à un écran, dans l'ordre où on en a besoin. */
export function sortesDAjout(f: Fiche): { valeur: SorteAjout; libelle: string }[] {
  const a = f.ajouts ?? { boutons: [], lignes: [] };
  const types = composantsDe(f).map(typeDe);
  const compte: { valeur: SorteAjout; libelle: string }[] = types.includes('wizard') ? [] : [{ valeur: 'chiffre', libelle: 'Un indicateur : un chiffre' }, { valeur: 'graphique', libelle: 'Un graphique' }, { valeur: 'repartition', libelle: 'Une répartition en tableau' }, { valeur: 'liste', libelle: 'Une liste d\'un objet' }];
  const pilotage = f.modele === 'dashboard';
  return [
    ...(pilotage ? compte : []),
    ...(f.chemins?.length ? [{ valeur: 'champ' as const, libelle: 'Des champs' }] : []),
    { valeur: 'section', libelle: 'Une section' },
    ...(types.includes('wizard') ? [{ valeur: 'etape' as const, libelle: 'Une étape' }] : [{ valeur: 'onglet' as const, libelle: types.includes('tab') ? 'Un onglet' : 'Des onglets : le premier' }]),
    ...(a.lignes?.length ? [{ valeur: 'tableau' as const, libelle: 'Un tableau de lignes' }] : []),
    ...(f.circuits?.length ? [{ valeur: 'delais' as const, libelle: 'Les délais par étape' }] : []),
    ...(a.boutons?.length ? [{ valeur: 'bouton' as const, libelle: 'Un bouton' }] : []),
    { valeur: 'message', libelle: 'Un message' },
    ...(pilotage ? [] : compte),
  ];
}
/** Section des délais par étape d'un objet qui a un circuit : combien de décisions, délai moyen et le plus long. */
const carteDesDelais = (entity: string) => ({
  card: {
    title: 'Délais par étape',
    content: [{ table: {
      entity, source: 'steps', group: ['circuit', 'step'], measure: ['count', 'avg:duration', 'max:duration'], filters: ['decidedAt'],
      columns: ['Circuit', 'Étape', 'Décisions', 'Délai moyen', 'Délai le plus long'], empty: 'Aucune décision sur cette période',
    } }],
  },
});

/** Un chiffre, un graphique, une répartition ou une liste d'un objet, avec ce qu'il faut pour se lire d'emblée. */
function noeudSurUnObjet(f: Fiche, v: Ajout, o: ObjetDuModule): Record<string, unknown> | string {
  const pris = composantsDe(f).map((c) => proprietes(c).id).filter(Boolean).map(String);
  const groupe = groupeDOffice(o);
  const label = (d: string) => v.titre.trim() || d;
  if (v.sorte === 'chiffre') { const l = label(o.pluriel); return { kpi: { id: nomEnTirets(l, pris), label: l, entity: o.nom, measure: 'count' } }; }
  if (v.sorte === 'liste') {
    const colonnes = o.champs.filter((c) => !c.long && !['image', 'file', 'json'].includes(c.type));
    const bind = [...colonnes.filter((c) => c.requis), ...colonnes.filter((c) => !c.requis)].slice(0, 4).map((c) => c.chemin);
    if (!bind.length) return `« ${o.label} » n'a pas de champ qui tienne dans une colonne`;
    const fiche = o.ecrans.find((e) => e.forme === 'form' && e.id !== f.nom);
    return { card: { title: label(o.pluriel), content: [{ table: { entity: o.nom, bind, ...(fiche ? { screen: fiche.id } : {}), empty: 'Rien à afficher' } }] } };
  }
  if (!groupe) return `« ${o.label} » n'a rien qui le répartisse : ni état, ni choix, ni lien, ni date`;
  const par = groupesDe(o).find((x) => x.valeur === groupe)?.libelle ?? '';
  const l = label(`${o.pluriel} par ${par.charAt(0).toLowerCase()}${par.slice(1)}`);
  const id = nomEnTirets(l, pris);
  return v.sorte === 'graphique' ? { chart: { id, label: l, entity: o.nom, group: groupe, measure: 'count', kind: 'bar' } } : { card: { title: l, content: [{ table: { id, entity: o.nom, group: [groupe], measure: ['count'] } }] } };
}

/** Ajout d'un bloc, à sa place d'après la ligne choisie dans le plan ; plusieurs champs se suivent dans l'ordre choisi. */
export function ajouter(f: Fiche | undefined, choisi: string | null, v: Ajout, objets: ObjetDuModule[] = []): AvecChoix {
  if (!f) return CHANGE;
  const libelle = v.libelle.trim() && v.chemins.length === 1 ? { label: v.libelle.trim() } : {};
  const titre = v.titre.trim();
  if (SUR_UN_OBJET.includes(v.sorte)) {
    const o = objets.find((x) => x.nom === v.objet);
    if (!o) return { erreur: 'choisissez l\'objet à montrer' };
    const n = noeudSurUnObjet(f, v, o);
    return typeof n === 'string' ? { erreur: n } : poserNoeud(f, n, choisi);
  }
  if (v.sorte === 'champ') return v.chemins.length ? poserNoeuds(f, v.chemins.map((bind) => ({ field: { bind, ...libelle } })), choisi) : { erreur: 'choisissez ce qui s\'ajoute' };
  const noeud = ({
    section: () => ({ card: { title: titre, content: [] } }),
    onglet: () => ({ tab: { label: titre, content: [] } }),
    etape: () => ({ step: { label: titre, content: [] } }),
    tableau: () => { const l = f.ajouts?.lignes?.[v.rang]; return l ? { table: { relation: l.relation, bind: l.colonnes, empty: 'Aucune ligne' } } : null; },
    delais: () => { const o = f.circuits?.[v.rang]; return o ? carteDesDelais(o.entite) : null; },
    bouton: () => { const b = f.ajouts?.boutons?.[v.rang]; return b ? { button: b.button } : null; },
    message: () => ({ alert: { variant: 'info', content: titre } }),
  } as Partial<Record<SorteAjout, () => Record<string, unknown> | null>>)[v.sorte]?.();
  if (!noeud) return { erreur: 'choisissez ce qui s\'ajoute' };
  return poserNoeud(f, noeud, choisi);
}
/** Plusieurs composants de même sorte, posés l'un après l'autre ; le dernier est choisi. */
export function poserNoeuds(f: Fiche, noeuds: Record<string, unknown>[], choisi: string | null): AvecChoix {
  const r = poserNoeud(f, noeuds[0]!, choisi);
  if (!('operations' in r) || noeuds.length === 1) return r;
  const [premiere] = r.operations as Operation[];
  const rang = premiere!.position as number;
  return {
    // Tous à la même place, du dernier au premier : ils se retrouvent dans l'ordre choisi.
    operations: [...noeuds].reverse().map((composant) => ({ ...premiere!, composant })),
    choisir: r.choisir?.replace(/\d+$/, String(rang + noeuds.length - 1)),
  };
}
/** Pose un composant neuf, à la place que lui donne le plan. */
export function poserNoeud(f: Fiche, noeud: Record<string, unknown>, choisi: string | null): AvecChoix {
  const tous = composantsDe(f);
  // Le premier onglet vient avec son groupe, à la fin de l'écran.
  const groupe = 'tab' in noeud && !tous.some((c) => typeDe(c) === 'tab');
  const fin = tous.filter((c) => /^\/content\/\d+$/.test(c.pointeur)).length;
  const p: any = groupe ? { position: fin, pointeur: `/content/${fin}/tabs/content/0` } : placerNouveau(tous, noeud, choisi);
  if (p.refus) return { erreur: p.refus };
  return {
    operations: [{ op: 'ajouterComposant', ...base(f), composant: groupe ? { tabs: { content: [noeud] } } : noeud, position: p.position, ...(p.parent ? { parent: p.parent, parentAttendu: trouver(f, p.parent)?.attendu } : {}), ...(p.slot ? { slot: p.slot } : {}) }],
    choisir: p.pointeur,
  };
}

// ---- Sur l'écran lui-même (src/studio/agencement-ecran.js) ------------------------------------------------------------

export type Cote = 'avant' | 'apres' | 'gauche' | 'droite' | 'dedans';
export type Largeur = 'toute' | 'moitie' | 'tiers' | 'quart';
export const NOMS_DES_LARGEURS: Record<Largeur, string> = { toute: 'Toute la largeur', moitie: 'La moitié', tiers: 'Un tiers', quart: 'Un quart' };
const enSaisie = (r: any): AvecChoix => (r.operations ? r : { erreur: r.refus ?? 'ce composant est déjà à cette place' });
/** Ce qu'agencer lit d'une fiche : le module, le nom, les composants. */
const lisible = (f: Fiche) => ({ module: f.module, nom: f.nom, composants: composantsDe(f) });
export const places = (f: Fiche, source: string | { noeud: Record<string, unknown> }, cible: string, cote: Cote): { operations?: Operation[]; refus?: string; surPlace?: boolean } => agencer(lisible(f), source, cible, cote) as any;
/** Pose un composant, neuf ou déplacé, contre un autre ou dans un bloc ; `attendu` : ceux que la page montrait. */
export function poserContre(f: Fiche | undefined, source: string | { noeud: Record<string, unknown> }, cible: string, cote: Cote, attendu: { source?: string | null; cible?: string | null } = {}): AvecChoix {
  if (!f || (typeof source === 'string' && typeDe(trouver(f, source)) !== attendu.source) || (cible && typeDe(trouver(f, cible)) !== attendu.cible)) return CHANGE;
  return enSaisie(agencer(lisible(f), source, cible, cote));
}
export const surLargeur = (f: Fiche | undefined, pointeur: string, type: string, l: Largeur): AvecChoix => (!f || typeDe(trouver(f, pointeur)) !== type ? CHANGE : enSaisie(elargir(lisible(f), pointeur, l)));

export type Piece = 'section' | 'tableau' | 'chiffre' | 'graphique' | 'message';
export const PIECES: { valeur: Piece; libelle: string; icone: 'objets' | 'liste' | 'info' | 'graphique' | 'courriel' }[] = [
  { valeur: 'section', libelle: 'Section', icone: 'objets' }, { valeur: 'tableau', libelle: 'Tableau', icone: 'liste' }, { valeur: 'chiffre', libelle: 'Indicateur', icone: 'info' },
  { valeur: 'graphique', libelle: 'Graphique', icone: 'graphique' }, { valeur: 'message', libelle: 'Message', icone: 'courriel' },
];
/** Le composant neuf d'une pièce glissée sur l'écran ; un compte ou une liste part de l'objet de l'écran, et se règle ensuite. */
export function noeudDeLaPiece(f: Fiche, piece: Piece, objets: ObjetDuModule[]): Record<string, unknown> | string {
  if (piece === 'section') return { card: { title: 'Nouvelle section', content: [] } };
  if (piece === 'message') return { alert: { variant: 'info', content: 'Message à écrire' } };
  const o = objets.find((x) => x.nom === f.entiteLocale) ?? objets[0];
  if (!o) return 'créez d\'abord un objet : ce bloc en montre les données';
  return noeudSurUnObjet(f, { sorte: piece === 'tableau' ? 'liste' : piece, chemins: [], libelle: '', titre: '', rang: 0, objet: o.nom }, o);
}
/** Champs de l'objet qui ne sont pas à l'écran, les obligatoires d'abord, et ceux qui y sont, avec leur composant. */
export function champsDeLEcran(f: Fiche, objets: ObjetDuModule[]): { libres: { chemin: string; label: string; requis: boolean }[]; poses: { chemin: string; label: string; pointeur: string }[] } {
  const requis = new Set((objets.find((x) => x.nom === f.entiteLocale)?.champs ?? []).filter((c) => c.requis).map((c) => c.chemin));
  const ou = new Map(composantsDe(f).filter((c) => natureDe(c) === 'champ').flatMap((c) => liste<string>(proprietes(c).bind).map((b) => [b, c.pointeur] as const)));
  const tous = ((f.chemins ?? []) as { chemin: string; label: string }[]);
  const libres = tous.filter((x) => !ou.has(x.chemin) && !x.chemin.includes('.')).map((x) => ({ ...x, requis: requis.has(x.chemin) }));
  return { libres: [...libres.filter((x) => x.requis), ...libres.filter((x) => !x.requis)], poses: tous.filter((x) => ou.has(x.chemin)).map((x) => ({ ...x, pointeur: ou.get(x.chemin)! })) };
}

// ---- Vues d'une liste (docs/conception-vues-et-ouverture.md) ----------------------------------------------------------

export const VUES_MAX = 8;
export const OUVERTURES: Option[] = [{ valeur: 'side', libelle: 'À côté de la liste' }, { valeur: 'split', libelle: 'En vue partagée' }, { valeur: 'center', libelle: 'Au centre' }, { valeur: 'page', libelle: 'En pleine page' }];
export interface VueDeListe { name: string; label: string; filter?: unknown; sort?: string[] }
export type GesteVue =
  | { geste: 'ajouter'; label: string; filtre: string | null }
  | { geste: 'label' | 'filter' | 'sort'; nom: string; valeur: string | null }
  | { geste: 'monter' | 'descendre' | 'retirer'; nom: string };
/**
 * Geste sur les vues d'une liste. Une liste a au moins deux vues : la première ajoutée vient avec « Toutes », et retirer
 * l'avant-dernière retire les onglets.
 */
export function surVues(f: Fiche | undefined, pointeur: string, type: string, g: GesteVue): Construite {
  const c = trouver(f, pointeur);
  if (!f || !c?.liste || typeDe(c) !== type) return { erreur: 'cette liste a changé depuis l\'ouverture de l\'écran : relisez-la, puis recommencez' };
  const modifier = (views: VueDeListe[] | null) => ({ op: 'modifierComposant', ...base(f), composant: pointeur, attendu: c.attendu, changements: { views } });
  const vues: VueDeListe[] = structuredClone(proprietes(c).views ?? []);
  if (g.geste === 'ajouter') {
    const label = g.label.trim();
    if (!label || !g.filtre) return { erreur: 'donnez un nom à la vue et choisissez ce qu\'elle montre' };
    if (!vues.length) vues.push({ name: 'toutes', label: 'Toutes' });
    if (vues.length >= VUES_MAX) return { erreur: `une liste a ${VUES_MAX} vues au plus` };
    return modifier([...vues, { name: nomEnTirets(label, vues.map((v) => v.name)), label, filter: g.filtre }]);
  }
  const i = vues.findIndex((v) => v.name === g.nom);
  if (i < 0) return { erreur: 'cette vue n\'existe plus' };
  if (g.geste === 'retirer') return modifier(vues.length > 2 ? vues.filter((v) => v.name !== g.nom) : null);
  if (g.geste === 'monter' || g.geste === 'descendre') {
    const j = i + (g.geste === 'monter' ? -1 : 1);
    if (j < 0 || j >= vues.length) return { erreur: 'cette vue est déjà à cette extrémité' };
    [vues[i], vues[j]] = [vues[j], vues[i]];
    return modifier(vues);
  }
  const { geste: cle, valeur } = g as Extract<GesteVue, { valeur: string | null }>;
  const suite: VueDeListe = { ...vues[i], ...(valeur === null ? {} : { [cle]: cle === 'sort' ? [valeur] : valeur }) };
  if (valeur === null) delete suite[cle as 'filter'];
  vues[i] = suite;
  return modifier(vues);
}

// ---- En-tête d'une fiche (docs/conception-en-tete-de-fiche.md) --------------------------------------------------------

export const PARTIES_EN_TETE = [
  { partie: 'reference', max: 1, titre: 'Référence', vide: 'Aucune' },
  { partie: 'marks', max: 3, titre: 'Marques', vide: 'Aucune', ajouter: 'Ajouter une marque…', aide: 'Un « oui ou non » : son nom s\'affiche quand la réponse est oui.' },
  { partie: 'subtitle', max: 4, titre: 'Sous-titre', vide: 'Aucun', ajouter: 'Ajouter un champ…' },
  { partie: 'values', max: 4, titre: 'Valeurs mises en avant', vide: 'Aucune', ajouter: 'Ajouter une valeur…', aide: 'La première s\'affiche en plus grand.' },
] as const;
export const lusDansLEnTete = (enTete: any, partie: string): string[] => liste<string>(enTete?.[partie]);
/** Une partie de l'en-tête réécrite, sur la fiche que la page tient. */
export function surEnTete(f: Fiche | undefined, partie: string, chemins: string[], max: number): Construite {
  if (!f?.enTete) return { erreur: 'cet écran a changé depuis son ouverture : relisez-le, puis recommencez' };
  if (chemins.length > max) return { erreur: `${max} au plus : retirez-en un d'abord` };
  const suite = { ...f.enTete.actuel };
  if (!chemins.length) delete suite[partie]; else suite[partie] = partie === 'reference' ? chemins[0] : chemins;
  return { op: 'modifierEcran', ...base(f), changements: { header: Object.keys(suite).length ? suite : null } };
}
