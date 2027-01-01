// « Et maintenant ? » (docs/conception-aider-l-analyste.md, section 2) : à côté de ce qu'on vient de créer, ce qu'il reste
// à faire pour que cela serve à quelqu'un. Le modèle dit ce qui est fait ; « Plus tard » laisse l'accueil le rappeler.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { appeler } from '../api/client';
import { useFiche } from '../api/requetes';
import { cleDeSuivi, defaire, saisir, suivis, suivre } from '../api/saisies';
import type { Element, Operation } from '../api/types';
import { Bouton, LienBouton } from '../atelier/base';
import { ChampChoix } from '../atelier/champs';
import { Icone } from '../atelier/Icone';
import { useLecture } from '../atelier/saisie';
import { essayer } from '../cadre/essai';
import { useMagasin } from '../magasin';
import { fenetre as fenetreCycles } from '../vues/cycles/commun';
import { fenetre as fenetreObjets } from '../vues/objets/commun';
import { adresseDe } from '../../../../src/studio/adresses.js';
import { ecransPourUnBouton, poserLeBouton } from './cycles';

interface Suite { cle: string; titre: string; accompli: string; detail: string; fait: boolean; necessaire?: boolean; facultatif?: boolean; roles?: { nom: string; label: string }[]; ecrans?: number; entite?: string }
export interface Reste { element: Element; titre: string; detail: string }
const SORTES = new Set(['entite', 'transition']);
const QUOI: Record<string, string> = { entite: 'L\'objet', transition: 'Le bouton' };

export const useRestes = () => useQuery({ queryKey: ['suites', 'restes'], queryFn: () => appeler<{ restes: Reste[] }>('GET', '/api/suites') });
const useSuites = (e: Element, actif: boolean) => useQuery({ queryKey: ['suites', cleDeSuivi(e)], enabled: actif, placeholderData: (avant) => avant, queryFn: () => appeler<{ titre?: string; suites: Suite[] }>('GET', `/api/suites?${new URLSearchParams(Object.entries(e).filter(([, v]) => typeof v === 'string') as [string, string][])}`) });
export const adresseGenerer = (module: string, entite: string) => `#/modele/objets/${module}?generer=${encodeURIComponent(entite)}`;

export function EtMaintenant({ element }: { element: Element }) {
  const suivi = useMagasin(suivis).some((e) => cleDeSuivi(e) === cleDeSuivi(element));
  const actif = suivi && SORTES.has(element.sorte);
  const fermee = useLecture();
  return actif && !fermee ? <Encart element={element} /> : null;
}

function Encart({ element }: { element: Element }) {
  const { data } = useSuites(element, true);
  const cycle = element.sorte === 'transition' ? { sorte: 'cycle', module: element.module, fonctionnalite: element.fonctionnalite, nom: element.cycle ?? 'workflow' } as Element : null;
  const { data: f } = useFiche(cycle);
  const [occupe, setOccupe] = useState(false);
  // Dernier geste fait d'ici : lui seul s'annule à cette place, les autres se modifient sur la fiche.
  const [dernier, setDernier] = useState<string | null>(null);
  const zone = useRef<HTMLElement>(null);
  const faits = data?.suites.filter((s) => s.fait).map((s) => s.cle).join() ?? '';
  useEffect(() => { if (dernier && !faits.split(',').includes(dernier) && !occupe) setDernier(null); }, [faits]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data?.suites.length) return null;
  const faire = async (cle: string, sur: Element, op: Operation | { operations: Operation[] }) => {
    setOccupe(true);
    try { await saisir(sur, op); setDernier(cle); zone.current?.focus(); } catch { /* le cadre dit le refus */ } finally { setOccupe(false); }
  };
  const annuler = async () => { setOccupe(true); try { if (await defaire('annuler')) setDernier(null); } finally { setOccupe(false); } };
  const { module, nom } = element as { module: string; nom: string };
  const geste = (s: Suite): ReactNode => {
    const choix = (label: string, op: (role: string) => Operation, sur: Element) => (s.roles?.length
      ? <ChampChoix label={label} labelCache valeur={null} options={s.roles.map((r) => ({ valeur: r.nom, libelle: r.label }))} changer={(r) => void faire(s.cle, sur, op(r))} />
      : <LienBouton petit href={`#/modele/droits/${module}`}>Créer un rôle</LienBouton>);
    switch (s.cle) {
      case 'montrer': {
        const absents = f ? ecransPourUnBouton(f, nom) : [];
        return s.ecrans ? <Bouton petit isDisabled={occupe || !absents.length} onPress={() => void faire(s.cle, cycle!, { operations: poserLeBouton(f!, absents, { id: nom, label: data.titre! }) })}>Le montrer</Bouton>
          : <LienBouton petit href={adresseGenerer(module, s.entite!)}>Créer la fiche</LienBouton>;
      }
      case 'qui': return choix('Qui peut s\'en servir', (r) => ({ op: 'modifierTransition', module, fonctionnalite: element.fonctionnalite, transition: nom, changements: { roles: [r] } }), cycle!);
      case 'prevenir': return <Bouton petit onPress={() => fenetreCycles.poser({ sorte: 'prevenir', cycle: cycle!, transition: nom })}>Choisir qui prévenir…</Bouton>;
      case 'ecrans': return <LienBouton petit href={adresseGenerer(module, nom)}>Créer ses écrans</LienBouton>;
      case 'droits': return choix('Qui le lit et le tient à jour', (role) => ({ op: 'modifierDroits', module, role, entite: nom, acces: 'write' }), element);
      case 'donnees': return <LienBouton petit href={adresseDe({ sorte: 'donnees', module, nom })!}>Ajouter des données</LienBouton>;
      case 'relier': return <Bouton petit onPress={() => fenetreObjets.poser({ sorte: 'relation', source: element })}>Relier…</Bouton>;
      default: return null;
    }
  };
  const reste = data.suites.filter((s) => !s.fait && !s.facultatif);
  return (
    <section className="et-maintenant" aria-labelledby="et-maintenant" ref={zone} tabIndex={-1}>
      <h3 id="et-maintenant">{reste.length ? 'Et maintenant ?' : 'Tout est prêt'}</h3>
      <p className="aide">{reste.length ? `${QUOI[element.sorte]} « ${data.titre} » existe.${reste.some((s) => s.necessaire) ? ' Il manque encore de quoi s\'en servir.' : ' Il peut déjà servir.'}` : 'Il ne manque rien pour s\'en servir.'}</p>
      <ol>{data.suites.map((s) => (
        <li key={s.cle} className={s.fait ? 'est-fait' : undefined}>
          {s.fait ? <span className="fait"><Icone nom="coche" taille={18} /><span className="sr">Fait : </span></span> : <span className="rond" />}
          <div><p>{s.fait ? s.accompli : s.titre}{s.facultatif && !s.fait && <small> (facultatif)</small>}</p>{!s.fait && <p className="aide">{s.detail}</p>}
            {!s.fait ? geste(s) : dernier === s.cle && <Bouton petit variante="nu" isDisabled={occupe} onPress={() => void annuler()}>Annuler</Bouton>}</div>
        </li>
      ))}</ol>
      <div className="suites-actions"><Bouton petit variante={reste.length ? 'simple' : 'principal'} onPress={() => void essayer()}>Essayer</Bouton>
        <Bouton petit variante="nu" onPress={() => suivre(element, false)}>{reste.some((s) => s.necessaire) ? 'Plus tard, le rappeler à l\'accueil' : reste.length ? 'Plus tard' : 'Fermer'}</Bouton></div>
    </section>
  );
}
