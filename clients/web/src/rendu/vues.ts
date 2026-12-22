// Vues d'une liste et place d'ouverture proposée par l'écran (attributs views et open, docs/conception-vues-et-ouverture.md).
import type { MetaApplication, Reference } from '../api/types';
import { useApplication } from '../contexte';
import { tableauPrincipal } from '../modele/modele';
import { affichage, useAffichageDEcran, type Conteneur } from '../theme/affichage';
import type { Composant } from './noeuds';

export interface VueDeListe {
  name: string;
  label: string;
  /** Règle filter, qualifiée par son module. */
  filter?: string;
  sort?: string[];
}

export const vuesDe = (c: Composant): VueDeListe[] => (Array.isArray(c.attributs.views) ? c.attributs.views as VueDeListe[] : []);

/** Où s'ouvre une ligne : dans un conteneur, ou sur la page de l'enregistrement. */
export type Ouverture = Conteneur | 'page';
const OUVERTURES: Record<string, Ouverture> = { side: 'cote', split: 'partage', center: 'centre', page: 'page' };

/** Lue une fois par écran servi : elle ne change qu'avec lui. */
const proposees = new WeakMap<object, Ouverture>();
const proposee = (meta: MetaApplication, ref: Reference): Ouverture => {
  const ecran = meta.screens[ref];
  if (!ecran) return 'cote';
  const deja = proposees.get(ecran);
  if (deja) return deja;
  const tableau = ecran.entity ? tableauPrincipal(ecran, ecran.entity) : null;
  const lue = OUVERTURES[String(tableau?.attributs.open)] ?? 'cote';
  proposees.set(ecran, lue);
  return lue;
};

/** Le choix de la personne pour cet écran, à défaut ce que l'écran propose. */
export const ouvertureChoisie = (meta: MetaApplication, ref: Reference): Ouverture => affichage.lire().ecrans[ref]?.conteneur ?? proposee(meta, ref);

export function useOuverture(ref: Reference): Ouverture {
  const { meta } = useApplication();
  return useAffichageDEcran(ref).conteneur ?? proposee(meta, ref);
}
