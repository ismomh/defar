// Entrée des schémas : React Flow et Dagre ne sont chargés qu'à l'ouverture d'un schéma, jamais avec la première page.
import { lazy, Suspense, useState } from 'react';
import { Segmente, Silhouette } from '../atelier/base';
import type { PropsSchema } from './types';

const Canevas = lazy(() => import('./Canevas'));
export const Schema = (p: PropsSchema) => <Suspense fallback={<div className="schema-attente" style={{ height: p.hauteur }}><Silhouette annonce="Dessin du schéma…" lignes={3} /></div>}><Canevas {...p} /></Suspense>;
export type { LienSchema, NoeudSchema, PropsSchema } from './types';

/** « Schéma | Liste », retenu par personne et par sorte de page dans son navigateur. */
export function useVueSchema(cle: string, defaut: 'schema' | 'liste' = 'schema', demandee = false) {
  const [vue, setVue] = useState<'schema' | 'liste'>(() => { if (demandee) return 'schema'; try { return (localStorage.getItem(`defar-vue:${cle}`) as 'schema') ?? defaut; } catch { return defaut; } });
  const changer = (v: 'schema' | 'liste') => { setVue(v); try { localStorage.setItem(`defar-vue:${cle}`, v); } catch { /* choix de cette page seulement */ } };
  return { vue, choix: <Segmente label="Présentation" valeur={vue} changer={changer} options={[{ valeur: 'schema', libelle: 'Schéma', icone: 'schema' }, { valeur: 'liste', libelle: 'Liste', icone: 'liste' }]} /> };
}
