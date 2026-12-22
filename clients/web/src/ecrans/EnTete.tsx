// En-tête déclaré d'une fiche (attribut header de l'écran, docs/conception-en-tete-de-fiche.md) : référence et marques
// à côté de l'état, sous-titre en une phrase, valeurs mises en avant. De l'affichage seulement : une valeur que la
// personne ne lit pas, ou qui est vide, n'y paraît pas.
import type { EnTeteDEcran, MetaApplication, Reference, Valeurs } from '../api/types';
import { useApplication } from '../contexte';
import { deduireChamp } from '../modele/champs';
import { libelleDeChemin, resoudreChemin } from '../modele/modele';
import { estVide } from '../modele/valeurs';
import { useValeurLiee, ValeurLue } from '../rendu/Champ';
import { useEcran } from '../rendu/contexte';
import { nombre, texte, type Noeud } from '../rendu/noeuds';

/** L'en-tête à montrer sur l'écran courant : celui d'un enregistrement déjà créé. */
function useEnTete(): { header: EnTeteDEcran; entite: Reference; valeurs: Valeurs } | null {
  const { ecran, entite, formulaire } = useEcran();
  const enregistrement = formulaire?.enregistrement;
  return ecran.header && entite && enregistrement ? { header: ecran.header, entite, valeurs: enregistrement } : null;
}

type Forme = 'reference' | 'suite' | 'valeur';

/** Une valeur de l'en-tête, telle qu'enregistrée : la saisie en cours ne la change pas. */
function ValeurDEnTete({ entite, valeurs, chemin, forme }: { entite: Reference; valeurs: Valeurs; chemin: string; forme: Forme }) {
  const { meta } = useApplication();
  const resolu = resoudreChemin(meta, entite, chemin);
  const valeur = useValeurLiee(entite, valeurs, chemin, chemin.includes('.'));
  if (!resolu.membre || estVide(valeur)) return null;
  const lue = <ValeurLue membre={resolu.membre} entite={resolu.entite} valeur={valeur} />;
  const libelle = libelleDeChemin(meta, resolu);
  if (forme === 'valeur') return <div data-en-tete={chemin}><dt>{libelle}</dt><dd>{lue}</dd></div>;
  return <span className={forme === 'reference' ? 'df-reference' : undefined} data-en-tete={chemin}><span className="df-masque">{libelle} : </span>{lue}</span>;
}

/** Au-dessus du titre, après la nature et l'état. */
export function ReferenceEtMarques({ partie }: { partie: 'reference' | 'marques' }) {
  const { meta } = useApplication();
  const e = useEnTete();
  if (!e) return null;
  if (partie === 'reference') return e.header.reference ? <ValeurDEnTete {...e} chemin={e.header.reference} forme="reference" /> : null;
  return <>{(e.header.marks ?? []).map((chemin) => <Marque key={chemin} {...e} chemin={chemin} libelle={libelleDeChemin(meta, resoudreChemin(meta, e.entite, chemin))} />)}</>;
}

function Marque({ entite, valeurs, chemin, libelle }: { entite: Reference; valeurs: Valeurs; chemin: string; libelle: string }) {
  return useValeurLiee(entite, valeurs, chemin, chemin.includes('.')) === true ? <span className="df-marque-de-fiche" data-en-tete={chemin}>{libelle}</span> : null;
}

/** Sous le titre : le sous-titre, puis les valeurs mises en avant. */
export function ValeursEnAvant() {
  const e = useEnTete();
  if (!e) return null;
  const { subtitle, values } = e.header;
  return (
    <>
      {subtitle?.length ? <p className="df-suite">{subtitle.map((chemin) => <ValeurDEnTete key={chemin} {...e} chemin={chemin} forme="suite" />)}</p> : null}
      {values?.length ? <dl className="df-valeurs-en-avant">{values.map((chemin) => <ValeurDEnTete key={chemin} {...e} chemin={chemin} forme="valeur" />)}</dl> : null}
    </>
  );
}

/** Une fenêtre se lit seule : ce qu'elle montre reste entier. */
const A_PART = new Set(['modal', 'drawer']);

/**
 * Contenu d'une fiche sans les valeurs que son en-tête montre déjà. Un champ encore modifiable reste, comme celui dont
 * la valeur est vide ; un bloc qui n'avait rien d'autre disparaît avec lui.
 */
export function sansRepetition(contenu: Noeud[], meta: MetaApplication, entite: Reference | null, header: EnTeteDEcran | undefined, enregistrement: Valeurs | null): Noeud[] {
  // Sans titre principal, l'en-tête n'a pas de place : la fiche garde tout.
  const titree = contenu.some((n) => n.type === 'composant' && n.nom === 'heading' && (nombre(n, 'level', 1) ?? 1) <= 1);
  if (!header || !enregistrement || !titree) return contenu;
  const montres = new Set([...(header.reference ? [header.reference] : []), ...(header.subtitle ?? []), ...(header.values ?? [])]);
  const repete = (n: Noeud): boolean => {
    if (n.type !== 'composant') return false;
    const chemin = texte(n, 'bind');
    if (!chemin || !montres.has(chemin) || estVide(enregistrement[chemin.split('.')[0]!])) return false;
    return n.nom === 'avatar' || deduireChamp(meta, entite, chemin, { creation: false, enregistrement, valeurs: enregistrement }).lectureSeule;
  };
  const alleger = (noeuds: Noeud[]): Noeud[] => {
    const gardes = noeuds.flatMap((n): Noeud[] => {
      if (repete(n)) return [];
      if (n.type !== 'composant' || A_PART.has(n.nom) || n.contenu.length === 0) return [n];
      const reste = alleger(n.contenu);
      if (reste === n.contenu) return [n];
      return reste.length || Object.keys(n.slots).length ? [{ ...n, contenu: reste }] : [];
    });
    return gardes.length === noeuds.length && gardes.every((n, i) => n === noeuds[i]) ? noeuds : gardes;
  };
  return alleger(contenu);
}
