// Entrée des schémas : React Flow et Dagre ne sont chargés qu'à l'ouverture d'un schéma, jamais avec la première page.
import { lazy, Suspense, useState } from 'react';
import { Segmente, Silhouette } from '../atelier/base';
import type { PropsSchema } from './types';

const Canevas = lazy(() => import('./Canevas'));
export const Schema = (p: PropsSchema) => <Suspense fallback={<div className="schema-attente" style={{ height: p.hauteur }}><Silhouette annonce="Dessin du schéma…" lignes={3} /></div>}><Canevas {...p} /></Suspense>;
export type { CarteSchema, GestesSchema, LienSchema, NoeudSchema, PropsSchema } from './types';

/** « Schéma | Liste », retenu par personne et par sorte de page dans son navigateur. `surChoix` : la page change aussi d'adresse. */
export function useVueSchema(cle: string, defaut: 'schema' | 'liste' = 'schema', { demandee = false, surChoix }: { demandee?: boolean; surChoix?: (v: 'schema' | 'liste') => void } = {}) {
  const [retenue, setRetenue] = useState<'schema' | 'liste'>(() => { try { return (localStorage.getItem(`defar-vue:${cle}`) as 'schema') ?? defaut; } catch { return defaut; } });
  const vue = demandee ? 'schema' : retenue;
  const changer = (v: 'schema' | 'liste') => { setRetenue(v); try { localStorage.setItem(`defar-vue:${cle}`, v); } catch { /* choix de cette page seulement */ } surChoix?.(v); };
  const segmente = (valeur: 'schema' | 'liste') => <Segmente label="Présentation" valeur={valeur} changer={changer} options={[{ valeur: 'schema', libelle: 'Schéma', icone: 'schema' }, { valeur: 'liste', libelle: 'Liste', icone: 'liste' }]} />;
  return { vue, choix: segmente(vue), segmente };
}
