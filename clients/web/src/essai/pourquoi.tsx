// « Pourquoi ? » (docs/conception-aider-l-analyste.md, section 4) : à l'essai mené par un studio, et là seulement, toucher un
// champ, un bouton ou un refus pose la question au studio. Ici : ce qu'un écran sait de ses propres éléments. Le panneau
// qui répond est à part (PanneauPourquoi.tsx), chargé quand on le demande.
import { useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from 'antd';
import type { Reference, Valeurs } from '../api/types';
import { ContexteSocle, useApplication, useSocle } from '../contexte';
import { libelleParDefaut } from '../modele/modele';
import { useEcran } from '../rendu/contexte';
import { texteDeContenu } from '../rendu/Rendu';
import { texte, type Composant } from '../rendu/noeuds';

export interface Question {
  sujet: 'champ' | 'bouton' | 'refus' | 'ecran';
  ecran: Reference;
  enregistrement?: string | null;
  valeurs?: Valeurs;
  champ?: string;
  transition?: string;
  operation?: string;
  message?: string;
}
export interface Geste { type: 'corriger' | 'personne' | 'champ'; libelle: string; cle?: string; personne?: string; champ?: string }
export interface Reponse {
  question: string;
  reponse: string;
  controles: { ok: boolean | null; phrase: string; detail?: string }[];
  geste: Geste | null;
  ou: { libelle: string; adresse: string } | null;
}

interface Etat { ouvert: boolean; vise: boolean; question: Question | null }
let etat: Etat = { ouvert: false, vise: false, question: null };
const abonnes = new Set<() => void>();
/** `ouvert` : le panneau est là ; `vise` : toucher un élément pose la question. */
export const enquete = {
  lire: () => etat,
  changer(x: Partial<Etat>) { etat = { ...etat, ...x }; for (const f of abonnes) f(); },
  abonner(f: () => void) { abonnes.add(f); return () => { abonnes.delete(f); }; },
  fermer() { enquete.changer({ ouvert: false, vise: false, question: null }); },
};
export const useEnquete = () => useSyncExternalStore(enquete.abonner, enquete.lire);

/** Écrans affichés, le dernier ouvert en tête : la fiche passe avant la liste qu'elle recouvre. */
let ecrans: { ref: Reference; question: () => Pick<Question, 'ecran' | 'enregistrement' | 'valeurs'> }[] = [];
export const ecranCourant = () => ecrans.at(-1)?.question() ?? null;
export function useEcranDeLEnquete(ref: Reference, enregistrement: string | null, valeurs: Valeurs | undefined) {
  const { publique } = useSocle();
  const actif = Boolean(publique.studio);
  useEffect(() => {
    if (!actif) return undefined;
    const moi = { ref, question: () => ({ ecran: ref, enregistrement, valeurs }) };
    ecrans = [...ecrans, moi];
    return () => { ecrans = ecrans.filter((e) => e !== moi); };
  }, [actif, enregistrement, ref, valeurs]);
}

const demander = (question: Question) => enquete.changer({ ouvert: true, question });
const useContexteDeQuestion = () => {
  const { ref, formulaire: f } = useEcran();
  return { ecran: ref, enregistrement: f?.enregistrement?.id ?? null, valeurs: f?.valeurs };
};

/** Lien « Pourquoi ? » d'un refus ; rien hors d'un essai mené par un studio. */
export function LienPourquoi(p: { champ?: string; message: string }) {
  return useContext(ContexteSocle)?.publique.studio ? <LienDuRefus {...p} /> : null;
}
function LienDuRefus({ champ, message }: { champ?: string; message: string }) {
  const contexte = useContexteDeQuestion();
  return <>{' '}<Button type="link" size="small" className="df-lien-pourquoi" aria-label={`Pourquoi ? ${message}`} onClick={() => demander({ sujet: 'refus', ...contexte, champ, message })}>Pourquoi ?</Button></>;
}

const OPERATIONS: Record<string, string> = { create: 'Ajouter', save: 'Enregistrer', delete: 'Supprimer' };
/** Ce qu'un composant d'écran permet de demander, ou null. */
function sujetDe(c: Composant): Pick<Question, 'sujet' | 'champ' | 'transition' | 'operation'> | null {
  const champ = texte(c, 'bind');
  if (champ && ['field', 'radio', 'segmented', 'checkbox'].includes(c.nom)) return { sujet: 'champ', champ };
  if (c.nom !== 'button') return null;
  const transition = texte(c, 'transition');
  const operation = texte(c, 'operation');
  return transition ? { sujet: 'bouton', transition } : operation && OPERATIONS[operation] ? { sujet: 'bouton', operation } : null;
}

/**
 * Pendant qu'on vise, chaque champ et chaque bouton devient une question. Son contenu est là, inerte ; s'il ne dessine
 * rien, ou si une condition ou un droit le masque (`cache`), son nom le remplace en pointillé, à sa place.
 */
export function Visee({ c, cache = false, children }: { c: Composant; cache?: boolean; children?: ReactNode }) {
  const { meta } = useApplication();
  const { entite } = useEcran();
  const { vise, question } = useEnquete();
  const contexte = useContexteDeQuestion();
  const sujet = vise ? sujetDe(c) : null;
  if (!vise) return cache ? null : <>{children}</>;
  if (!sujet) {
    if (!cache) return <>{children}</>;
    const dedans = [...c.contenu, ...Object.values(c.slots).flat()].filter((n): n is Composant => n.type === 'composant');
    return <>{dedans.map((n, i) => <Visee key={i} c={n} cache />)}</>;
  }
  const bouton = sujet.sujet === 'bouton';
  const nom = sujet.champ
    ? texte(c, 'label') ?? (entite ? meta.entities[entite]?.members[sujet.champ.split('.')[0]!]?.label : undefined) ?? libelleParDefaut(sujet.champ)
    : texteDeContenu(c.contenu) || OPERATIONS[sujet.operation ?? ''] || libelleParDefaut(sujet.transition ?? '');
  const choisi = question?.sujet === sujet.sujet && question.champ === sujet.champ && question.transition === sujet.transition && question.operation === sujet.operation;
  const poser = () => demander({ ...contexte, ...sujet });
  return (
    <div
      className={`df-visee${bouton ? ' df-visee-bouton' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={`Pourquoi ? ${nom}${cache ? ', absent' : ''}`}
      aria-pressed={choisi}
      data-visee={sujet.champ ?? sujet.transition ?? sujet.operation}
      onClick={(e) => { e.stopPropagation(); poser(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); poser(); } }}
    >
      {cache ? null : <div className="df-visee-dedans" inert>{children}</div>}
      <span className="df-visee-absent">{nom}, absent</span>
    </div>
  );
}
