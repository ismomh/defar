// Composer une règle : les blocs à gauche, l'essai à droite, la phrase en tête. Rien n'est écrit avant
// « Enregistrer » ; annuler et refaire portent sur les gestes de cette page.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { arbreDe, blocs, complet, expressionDe, memeExpression, poserA, TROU, utile, vierge } from '../../../../../src/studio/composeur-regle.js';
import { appeler } from '../../api/client';
import type { AFaire, Reponse } from '../../api/saisies';
import type { Element } from '../../api/types';
import { Alerte, Bouton, BoutonIcone, Silhouette } from '../../atelier/base';
import { useLecture, useSaisie } from '../../atelier/saisie';
import { noterEnCours } from '../../cadre/route';
import { Condition, Valeur } from './Blocs';
import { Choisir } from './Choisir';
import { Compose, type AChoisir, type Composition, type Essai, type Noeud, type VocabulaireDeRegle } from './contexte';
import { VoletEssai } from './Essai';

export interface ARegler {
  /** Fiche qui garde la saisie. */
  element: Element;
  module: string;
  entite: string;
  genre: 'condition' | 'valeur';
  usage: string | null;
  depart: unknown;
  /** Attribut dont on compose le calcul. */
  attribut?: string;
  /** Règle enregistrée, que nomme un scénario. */
  regle?: string;
  enregistrer: (expr: any) => AFaire;
  apres?: (r: Reponse) => void;
  /** Ce qui manque ailleurs dans la page (un message). */
  empeche?: string | null;
  /** « En faire un scénario » : la page qui sait où le ranger. */
  scenario?: (essai: { enregistrement: string; modifs: Record<string, any>; persona: string | null }) => Promise<void>;
  /** Ce que la règle doit dire, au-dessus de ses lignes. */
  tete?: ReactNode;
  /** Barre de la page, qui reçoit annuler, refaire et enregistrer. */
  children: (gestes: ReactNode) => ReactNode;
}
const FAMILLES: Record<string, string> = { integer: 'nombre', decimal: 'nombre', amount: 'nombre', date: 'date', datetime: 'instant', time: 'heure', boolean: 'oui', enum: 'liste', relation: 'objet' };

export function useVocabulaire(module: string, entite: string) {
  return useQuery({ queryKey: ['regle-mots', module, entite], queryFn: () => appeler<VocabulaireDeRegle>('GET', `/api/regles/vocabulaire?${new URLSearchParams({ module, entite })}`), staleTime: 0 });
}
function useTard<T>(v: T, ms: number): T {
  const [tard, setTard] = useState(v);
  useEffect(() => { const h = window.setTimeout(() => setTard(v), ms); return () => window.clearTimeout(h); }, [v, ms]);
  return tard;
}

/** Ni le calcul qu'on écrit ni la règle qu'on compose ne se citent eux-mêmes : ils ne finiraient jamais. */
export function sansSoi(voc: VocabulaireDeRegle, attribut?: string, regle?: string): VocabulaireDeRegle {
  const o = voc.objets[voc.objet];
  return { ...voc, regles: voc.regles.filter((r) => r.ref !== regle), ...(attribut && o ? { objets: { ...voc.objets, [voc.objet]: { ...o, champs: o.champs.filter((c) => c.nom !== attribut) } } } : {}) };
}

/** Un groupe à la racine, même pour une seule ligne : on peut toujours en ajouter une. */
const racine = (genre: 'condition' | 'valeur', arbre: Noeud): Noeud => (genre === 'condition' && !['groupe', 'quand'].includes(arbre.c) ? { c: 'groupe', mode: 'toutes', lignes: [arbre] } : arbre);

export function Composeur(p: ARegler) {
  const requete = useVocabulaire(p.module, p.entite);
  if (requete.isError) return <Alerte ton="erreur" titre="Cette règle ne peut pas être composée">{(requete.error as Error).message}</Alerte>;
  if (!requete.data) return <Silhouette annonce="Préparation de la règle…" />;
  return <Table {...p} voc={requete.data} />;
}

function Table({ element, module, entite, genre, usage, depart, attribut: calcule, regle, enregistrer, apres, empeche, scenario, tete, children, voc }: ARegler & { voc: VocabulaireDeRegle }) {
  const cle = useId();
  const mots = useMemo(() => sansSoi(voc, calcule, regle), [voc, calcule, regle]);
  const attribut = calcule ? voc.objets[voc.objet]?.champs.find((x) => x.nom === calcule) : undefined;
  const fermee = useLecture();
  const { occupe, saisir } = useSaisie(element);
  const [initial, setInitial] = useState<Noeud>(() => (depart === undefined || depart === null ? vierge(genre) : racine(genre, arbreDe(depart, genre))));
  const [passe, setPasse] = useState<Noeud[]>([]);
  const [futur, setFutur] = useState<Noeud[]>([]);
  const [arbre, setArbre] = useState<Noeud>(initial);
  const [aChoisir, setAChoisir] = useState<AChoisir | null>(null);
  const [enregistrement, setEnregistrement] = useState<string | null>(null);
  const [modifs, setModifs] = useState<Record<string, any>>({});
  const [persona, setPersona] = useState<string | null>(null);
  const [preparation, setPreparation] = useState(false);
  const poser = (n: Noeud) => { setPasse((x) => [...x.slice(-99), arbre]); setFutur([]); setArbre(n); };
  const revenir = () => { const n = passe.at(-1); if (n === undefined) return; setPasse(passe.slice(0, -1)); setFutur([arbre, ...futur]); setArbre(n); };
  const refaire = () => { const n = futur[0]; if (n === undefined) return; setFutur(futur.slice(1)); setPasse([...passe, arbre]); setArbre(n); };

  const vide = genre === 'condition' ? arbre.c === 'groupe' && !arbre.lignes.length : arbre.v === 'trou';
  const fini = complet(arbre);
  const change = JSON.stringify(arbre) !== JSON.stringify(initial) && !(fini && complet(initial) && memeExpression(expressionDe(arbre), expressionDe(initial)));
  useEffect(() => { noterEnCours(cle, change ? 'la règle que vous composez' : null); return () => noterEnCours(cle, null); }, [cle, change]);

  // L'essai porte sur ce qui se calcule déjà : une ligne inachevée n'empêche pas de voir les autres.
  const corps = useMemo(() => ({ module, entite, arbre, usage, attribut: attribut?.nom ?? null, enregistrement, modifs, persona }), [module, entite, arbre, usage, attribut?.nom, enregistrement, modifs, persona]);
  const tard = useTard(corps, 200);
  const essayable = utile(tard.arbre) !== null;
  const requete = useQuery({ queryKey: ['regle-essai', tard], queryFn: () => appeler<Essai>('POST', '/api/regles/essai', tard), enabled: essayable, placeholderData: keepPreviousData, gcTime: 60_000, staleTime: 30_000 });
  const essai = essayable ? requete.data : undefined;
  // Les réponses de chaque ligne ne valent que pour l'arbre qui les a données.
  const aJour = tard === corps && !requete.isPlaceholderData;

  const nature = attribut ? { famille: FAMILLES[attribut.type ?? ''] ?? 'texte', valeurs: attribut.valeurs, cible: attribut.cible } : null;
  const c: Composition = { voc: mots, usage, lecture: Boolean(fermee), vus: aJour ? essai?.choisi?.blocs ?? {} : {}, poser: (chemin, n) => poser(poserA(arbre, chemin, n) ?? vierge(genre)), choisir: setAChoisir, resultat: genre === 'valeur' ? nature : null };
  const ecrire = async () => {
    const r = await saisir(enregistrer(expressionDe(arbre)));
    if (r) { noterEnCours(cle, null); setInitial(arbre); apres?.(r); }
  };
  const trous = blocs(arbre).filter((b: { n: Noeud }) => b.n.v === 'trou').length;
  const manque = fermee ?? (vide ? 'Ajoutez d\'abord une ligne.' : !fini ? (trous ? `Il reste ${trous > 1 ? `${trous} places` : 'une place'} à remplir.` : 'Un groupe ou un tableau est encore vide.') : !change ? 'Rien n\'a changé.' : empeche ?? null);
  const gestes = <>
    <BoutonIcone nom="Annuler le dernier geste" icone="annuler" isDisabled={!passe.length} onPress={revenir} />
    <span className="est-retourne"><BoutonIcone nom="Refaire" icone="annuler" isDisabled={!futur.length} onPress={refaire} /></span>
    <Bouton variante="principal" empeche={manque} isPending={occupe} onPress={() => void ecrire()}>Enregistrer</Bouton>
  </>;
  return (
    <Compose.Provider value={c}>
      {children(gestes)}
      <div className="composeur" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) refaire(); else revenir(); } }}>
        <section className="composeur-blocs" aria-label="La règle">
          {tete}
          {fermee && <p className="aide" role="status">{fermee}</p>}
          {vide && <p className="aide">{genre === 'condition' ? INVITES[usage ?? 'condition'] ?? INVITES.condition : 'Dites d\'où vient la valeur : un calcul, des lignes liées, ou un tableau de décision.'}</p>}
          {genre === 'condition' ? <Condition n={arbre} chemin="" relation={null} />
            : <div className="valeur-calculee">{attribut && <p className="phrase-de-regle"><b>{attribut.label}</b> vaut</p>}<Valeur n={arbre} chemin="" relation={null} titre="Valeur" nature={nature} />
              {!vide && !fermee && !['trou', 'champ', 'constante'].includes(arbre.v) && <Bouton petit variante="nu" icone="corbeille" onPress={() => poser(TROU)}>Repartir de zéro</Bouton>}</div>}
        </section>
        <aside className="composeur-essai" aria-label="Essai">
          <h2>Essayée sur le jeu d'essai</h2>
          {aJour && essai?.phrase && !vide && <p className="phrase-dite" role="status">{essai.phrase}</p>}
          {essai?.signaux.length ? <ul className="signaux">{essai.signaux.map((s) => <li key={s.texte} className={s.ton === 'erreur' ? 'est-faute' : 'est-attention'}>{s.texte}</li>)}</ul> : null}
          {requete.isError && <p className="formulaire-refus est-faute" role="alert">{(requete.error as Error).message}</p>}
          <div aria-busy={!aJour}><VoletEssai essai={essai} usage={usage} complet={essayable} modifs={modifs} changer={setModifs} choisir={(id) => { setEnregistrement(id); setModifs({}); }} persona={persona} prendre={setPersona}
              scenario={scenario && regle && essai?.choisi ? { occupe: preparation, empeche: fermee ?? (vide || change ? 'Enregistrez d\'abord la règle.' : null), faire: () => { setPreparation(true); void scenario({ enregistrement: essai.choisi!.id, modifs, persona }).finally(() => setPreparation(false)); } } : undefined} /></div>
        </aside>
      </div>
      {aChoisir && <Choisir c={aChoisir} fermer={() => setAChoisir(null)} />}
    </Compose.Provider>
  );
}
const INVITES: Record<string, string> = {
  condition: 'Quand cette règle est-elle vraie ? Ajoutez une première ligne.', validation: 'Que faut-il pour que la saisie soit acceptée ? Ajoutez une première ligne.', filter: 'Quels enregistrements cette règle laisse-t-elle voir ? Ajoutez une première ligne.',
};
