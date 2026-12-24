// Ce que tout le client partage : l'accès à l'API, la session, les métadonnées publiques (socle),
// puis, une fois quelqu'un connecté, l'utilisateur et le modèle qu'il voit (application).
import { createContext, useContext } from 'react';
import type { Api } from './api/api';
import type { MetaApplication, MetaPublique, MetaSession, Reference } from './api/types';
import type { Regionalisation } from './modele/valeurs';
import type { FournisseurDeSession } from './session/fournisseur';

export interface Socle {
  api: Api;
  fournisseur: FournisseurDeSession;
  publique: MetaPublique;
  region: Regionalisation;
}

export const ContexteSocle = createContext<Socle | null>(null);

export function useSocle(): Socle {
  const socle = useContext(ContexteSocle);
  if (!socle) throw new Error('le socle du client est absent');
  return socle;
}

export interface Application {
  /** Clé de l'utilisateur connecté : elle cloisonne les données gardées en mémoire. */
  cle: string;
  session: MetaSession;
  meta: MetaApplication;
}

export const ContexteApplication = createContext<Application | null>(null);

export function useApplication(): Application {
  const application = useContext(ContexteApplication);
  if (!application) throw new Error("l'application n'est pas chargée");
  return application;
}

/** Adresses des pages du client : lisibles et partageables. */
export const adresses = {
  accueil: '/',
  taches: '/taches',
  notifications: '/notifications',
  parametres: '/parametres',
  /** Remplacements ; miens : ceux de la personne, même si elle en gère d'autres ; nommer : le formulaire est ouvert. */
  remplacements: '/remplacements',
  mesRemplacements: '/remplacements?vue=miens',
  nommerUnRemplacant: '/remplacements?vue=miens&nommer=1',
  reprises: '/reprise',
  /** Page d'une reprise de données (« module:nom »). */
  reprise(id: string): string {
    const i = id.indexOf(':');
    return `/reprise/${encodeURIComponent(id.slice(0, i))}/${encodeURIComponent(id.slice(i + 1))}`;
  },
  lot(reprise: string, lot: string): string {
    return `${adresses.reprise(reprise)}/lots/${encodeURIComponent(lot)}`;
  },
  ecran(ref: string): string {
    const i = ref.indexOf(':');
    return `/e/${encodeURIComponent(ref.slice(0, i))}/${encodeURIComponent(ref.slice(i + 1))}`;
  },
  /** Suppressions et exports d'une entité (« module:Entité »). */
  sorties(entite: Reference): string {
    const i = entite.indexOf(':');
    return `/sorties/${encodeURIComponent(entite.slice(0, i))}/${encodeURIComponent(entite.slice(i + 1))}`;
  },
  creation(ref: string): string {
    return `${adresses.ecran(ref)}/nouveau`;
  },
  enregistrement(ref: string, id: string): string {
    return `${adresses.ecran(ref)}/${encodeURIComponent(id)}`;
  },
};
