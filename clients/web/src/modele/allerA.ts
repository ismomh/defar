// Ce que propose la fenêtre « Aller à » (docs/conception-listes-avancees.md, maquette UX-K) : écrans du menu, vues de leurs
// listes, dossiers récents, et le texte à chercher dans une liste. Rien au-delà de ce que la personne voit déjà.
import type { MetaApplication, Reference } from '../api/types';
import { adresses } from '../contexte';
import { avecFicheOuverte } from '../rendu/etatDeListe';
import { vuesDe } from '../rendu/vues';
import type { DossierRecent } from './dossiersRecents';
import { estFormulaire, listePrincipale } from './modele';

export type SorteDeDestination = 'ecran' | 'vue' | 'recent' | 'recherche';

export interface Destination {
  cle: string;
  sorte: SorteDeDestination;
  libelle: string;
  /** Partie du libellé qui répond à la saisie. */
  trouve: [debut: number, fin: number] | null;
  detail?: string;
  icone?: string;
  etat?: { entite: Reference; attribut: string; code: string };
  adresse: string;
  /** État de l'historique : la recherche n'entre jamais dans l'adresse. */
  historique?: { recherche: string };
}
export interface GroupeDeDestinations { titre: string; destinations: Destination[] }

/** Entrée de menu telle que la coquille la montre, y compris celles de la plateforme. */
export interface EntreeOuvrable { cle: string; libelle: string; groupe: string; icone: string; adresse: string; ecran?: Reference }

const LISTES_AU_PLUS = 3;
const net = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’ʼ]/g, "'").toLowerCase();

/** Place de la saisie dans un libellé, au début d'un mot, sans égard aux accents ni aux majuscules. */
export function trouver(libelle: string, saisie: string): [number, number] | null {
  const mot = net(saisie.trim()).replace(/\s+/g, ' ');
  if (!mot) return null;
  let texte = '';
  const places: number[] = [];
  for (let i = 0; i < libelle.length; i += 1) {
    const lettre = net(libelle[i]!);
    for (let k = 0; k < lettre.length; k += 1) places.push(i);
    texte += lettre;
  }
  for (let i = texte.indexOf(mot); i >= 0; i = texte.indexOf(mot, i + 1)) {
    if (i > 0 && /[\p{L}\p{N}]/u.test(texte[i - 1]!)) continue;
    return [places[i]!, places[i + mot.length] ?? libelle.length];
  }
  return null;
}

export interface Contexte {
  meta: MetaApplication;
  entrees: EntreeOuvrable[];
  recents: readonly DossierRecent[];
  taches: number;
  /** Écran du menu où se trouve la personne : sa liste est proposée la première. */
  ici: Reference | null;
  /** Nom de l'écran d'un dossier récent dans le menu. */
  nomDeLEcran(ref: Reference): string;
}

/** Tout ce qui peut s'ouvrir, préparé une fois à l'ouverture de la fenêtre. */
export interface Destinations { ecrans: Destination[]; vues: Destination[]; recents: Destination[]; listes: { ref: Reference; libelle: string }[] }

export function destinationsDe({ meta, entrees, recents, taches, ici, nomDeLEcran }: Contexte): Destinations {
  const ecrans: Destination[] = [
    { cle: 'taches', sorte: 'ecran', libelle: 'Mes tâches', trouve: null, detail: taches > 0 ? `${taches} en attente` : 'Aucune en attente', icone: 'check-circle', adresse: adresses.taches },
    ...entrees.map((e): Destination => ({ cle: `ecran:${e.cle}`, sorte: 'ecran', libelle: e.libelle, trouve: null, detail: e.groupe, icone: e.icone, adresse: e.adresse })),
  ];
  const vues: Destination[] = [];
  const listes: Destinations['listes'] = [];
  for (const { ecran: ref, libelle, adresse } of entrees) {
    const ecran = ref ? meta.screens[ref] : undefined;
    const liste = ecran && !estFormulaire(ecran) ? listePrincipale(ecran) : null;
    if (!ref || !liste) continue;
    // La première vue s'ouvre avec l'écran : elle ferait double emploi.
    for (const v of vuesDe(liste).slice(1)) vues.push({ cle: `vue:${ref}:${v.name}`, sorte: 'vue', libelle: v.label, trouve: null, detail: `Vue de ${libelle}`, icone: 'filter', adresse: `${adresse}?vue=${encodeURIComponent(v.name)}` });
    if (Object.hasOwn(liste.attributs, 'search') && !listes.some((l) => l.ref === ref)) listes.push({ ref, libelle });
  }
  listes.sort((a, b) => Number(b.ref === ici) - Number(a.ref === ici));
  return {
    ecrans,
    vues,
    listes,
    // Un écran ou une entité que la personne ne voit plus n'est plus proposé.
    recents: recents.filter((d) => meta.screens[d.ecran] && meta.entities[d.entite]).map((d): Destination => ({
      cle: `recent:${d.entite}:${d.id}`,
      sorte: 'recent',
      libelle: d.titre,
      trouve: null,
      detail: nomDeLEcran(d.ecran),
      icone: 'clock',
      ...(d.etat ? { etat: { entite: d.entite, ...d.etat } } : {}),
      adresse: d.aCote ? avecFicheOuverte(adresses.ecran(d.ecran), d.id) : adresses.enregistrement(d.ecran, d.id),
    })),
  };
}

/** Groupes à montrer pour une saisie ; `rien` : aucun écran, vue ni dossier récent n'y répond. */
export function proposer(d: Destinations, saisie: string): { groupes: GroupeDeDestinations[]; rien: boolean } {
  const recherche = saisie.trim();
  const pleins = (groupes: GroupeDeDestinations[]) => groupes.filter((g) => g.destinations.length > 0);
  if (!recherche) return { groupes: pleins([{ titre: 'Ouverts récemment', destinations: d.recents }, { titre: 'Écrans', destinations: d.ecrans }]), rien: false };
  const repond = (liste: Destination[]) => liste.flatMap((x) => { const trouve = trouver(x.libelle, recherche); return trouve ? [{ ...x, trouve }] : []; });
  const trouves = pleins([{ titre: 'Écrans et vues', destinations: repond([...d.ecrans, ...d.vues]) }, { titre: 'Ouverts récemment', destinations: repond(d.recents) }]);
  const listes = d.listes.slice(0, LISTES_AU_PLUS).map((l): Destination => ({
    cle: `recherche:${l.ref}`, sorte: 'recherche', libelle: `Chercher « ${recherche} » dans ${l.libelle}`, trouve: null, icone: 'search', adresse: adresses.ecran(l.ref), historique: { recherche },
  }));
  return { groupes: [...trouves, ...pleins([{ titre: 'Chercher dans une liste', destinations: listes }])], rien: trouves.length === 0 };
}
