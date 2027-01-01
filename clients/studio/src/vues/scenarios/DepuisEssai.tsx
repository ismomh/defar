// « En faire un scénario » : les gestes du dernier essai, dans l'ordre, deviennent des étapes. On écarte un geste, on
// coche ce qui doit rester vrai. Seul l'état où mène une action est coché d'avance : un scénario qui ne vérifie rien
// passe toujours, et personne ne le voit.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { avecConstats } from '../../../../../src/studio/etape-scenario.js';
import { useState } from 'react';
import { appeler } from '../../api/client';
import type { Element } from '../../api/types';
import { Alerte, Bouton, LienBouton, pluriel, Vide } from '../../atelier/base';
import { Case, ChampTexte } from '../../atelier/champs';
import { Formulaire } from '../../atelier/saisie';
import { essayer } from '../../cadre/essai';
import { SelonFiche } from '../../gabarits';
import { adresseNouveau, elementScenario, identifiant } from '../../metier/scenarios';
import { useScenarios } from './commun';

interface Constat { cle: string; phrase: string; attente: any; /** L'état atteint : coché d'avance. */ propose?: boolean }
interface EtapeLue { etape: any; garde: boolean; manque?: number; texte: string; qui?: string; attentes: string[]; ecart?: string; constats: Constat[] }
interface Lu { gestes: number; ignores: string[]; trop: boolean; empeche?: string; etapes: EtapeLue[] }
export interface Resume { gestes: number; module?: string; fonctionnalite?: string }

/** Ce qu'on a fait dans le dernier essai : relu chaque fois qu'on revient, l'essai continue ailleurs. */
export const useEssai = () => useQuery({ queryKey: ['essai-gestes'], queryFn: () => appeler<Resume>('GET', '/api/scenarios/essai'), staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: 'always' });
const useLecture = (module: string, fonctionnalite: string, sans: string) => useQuery({ queryKey: ['essai-etapes', module, fonctionnalite, sans], queryFn: () => appeler<Lu>('GET', `/api/scenarios/essai?${new URLSearchParams({ module, fonctionnalite, sans })}`), staleTime: 0, gcTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: 'always', placeholderData: keepPreviousData });

/** L'invitation, là où l'on écrit un scénario ; rien si l'essai n'a servi qu'à regarder. */
export function DepuisMonEssai({ ici }: { ici?: { module: string; fonctionnalite: string } }) {
  const { data } = useEssai();
  const f = ici ?? (data?.module ? { module: data.module, fonctionnalite: data.fonctionnalite! } : null);
  if (!data?.gestes || !f) return null;
  return <Alerte titre={`Votre dernier essai compte ${pluriel(data.gestes, 'geste')}`} actions={<LienBouton href={`${adresseNouveau(f.module, f.fonctionnalite)}&essai=1`}>En faire un scénario</LienBouton>}>Chaque geste devient une étape, et vous choisissez ce qui doit rester vrai.</Alerte>;
}

/** Vaut-il d'être montré d'emblée ? Ce qui a été saisi se relit déjà dans le geste, « personne » apprend peu, et la liste des actions permises est longue. */
const premier = (e: EtapeLue, c: Constat) => !['can', 'cannot'].includes(c.cle) && ![c.attente.awaiting, c.attente.notified].some((l) => l?.length === 0) && !Object.keys(c.attente.values ?? {}).some((m) => Object.hasOwn(e.etape.with ?? {}, m));

const enTete = (t: string) => t[0]!.toUpperCase() + t.slice(1);

type Lues = { titre: string; tenu: boolean; [constat: `c_${string}`]: boolean };
const nomDe = (i: number, c: Constat) => `c_${i}_${JSON.stringify(c.attente)}` as const;
/** Coché : ce que l'analyste a dit, sinon ce que le studio propose. */
const coche = (v: Lues, i: number, c: Constat): boolean => v[nomDe(i, c)] ?? Boolean(c.propose);

export function DepuisEssai({ element, depart }: { element: Element; depart: string }) {
  const { module, nom: fonctionnalite } = element as { module: string; nom: string };
  const { data: liste } = useScenarios();
  const [sans, setSans] = useState<number[]>([]); // gestes décochés
  const lecture = useLecture(module, fonctionnalite, sans.join(','));
  const ouvrir = (v: Lues) => elementScenario({ module, fonctionnalite, nom: identifiant(v.titre, module, liste?.scenarios) });
  return (
    <SelonFiche requete={lecture} frais>{(lu) => (!lu.etapes.length ? (
      <Vide titre="Aucun geste à reprendre" action={<Bouton variante="principal" onPress={() => void essayer()}>Essayer</Bouton>}><p>Dans l'application à l'essai, agissez comme une personne : créez, soumettez, validez. Puis revenez ici.</p>{lu.ignores.length > 0 && <Ignores liste={lu.ignores} />}</Vide>
    ) : (
      <Formulaire<Lues> sujet="Nouveau scénario" element={element} depart={{ titre: '', tenu: false }} bouton="Créer le scénario" fermer={() => { location.hash = depart; }}
        controler={(v) => ({ titre: v.titre.trim() ? null : 'Ce champ est obligatoire.' })}
        op={(v) => (lecture.isPlaceholderData ? { erreur: 'Un instant : les gestes se rejouent.' } : ecrire(lu, v, { module, fonctionnalite, id: identifiant(v.titre, module, liste?.scenarios) }))}
        ouvrir={ouvrir}>
        {({ v, poser, erreurs }) => (
          <>
            <ChampTexte label="Ce que montre le scénario" requis valeur={v.titre} erreur={erreurs.titre} changer={(titre) => poser({ titre })} invite="Une demande soumise est validée par le chef de service" />
            <Etapes lu={lu} occupe={lecture.isPlaceholderData} sans={sans} ecarter={setSans} v={v} poser={poser} />
            <Case label="Tenu à l'écart de l'assistant" valeur={v.tenu} changer={(tenu) => poser({ tenu })} />
          </>
        )}
      </Formulaire>
    ))}</SelonFiche>
  );
}

function ecrire(lu: Lu, v: Lues, { module, fonctionnalite, id }: { module: string; fonctionnalite: string; id: string }) {
  const steps = lu.etapes.flatMap((e, i) => (e.garde ? [avecConstats(e.etape, e.constats.filter((c) => coche(v, i, c)).map((c) => c.attente))] : []));
  if (!steps.length) return { erreur: 'Gardez au moins un geste.' };
  return { op: 'ajouterScenario', module, fonctionnalite, scenario: { id, label: v.titre.trim(), ...(v.tenu ? { holdout: true } : {}), steps } };
}

interface Choix { v: Lues; poser: (p: Partial<Lues>) => void; sans: number[]; ecarter: (l: number[]) => void }
function Etapes({ lu, occupe, ...choix }: { lu: Lu; occupe: boolean } & Choix) {
  return (
    <section className="groupe-etape" aria-label="Vos gestes" aria-busy={occupe}>
      <h3>Vos gestes</h3>
      <p className="aide">Décochez un geste fait par erreur. Dessous, ce que l'application a répondu : ce qui est coché devra rester vrai, le reste n'est pas vérifié. L'état atteint l'est d'avance.</p>
      {lu.empeche && <Alerte ton="attention" titre="Ces gestes ne se rejouent pas sur le modèle actuel">{lu.empeche}</Alerte>}
      {lu.trop && <Alerte ton="attention" titre={`Seuls les ${lu.gestes} premiers gestes sont là`}>Un scénario montre un cas à la fois. Pour en montrer un autre, remettez l'essai au départ.</Alerte>}
      {lu.ignores.length > 0 && <Ignores liste={lu.ignores} />}
      <ol className="etapes-scenario">{lu.etapes.map((e, i) => <Geste key={i} e={e} i={i} {...choix} />)}</ol>
    </section>
  );
}

function Geste({ e, i, v, poser, sans, ecarter }: { e: EtapeLue; i: number } & Choix) {
  const cases = (l: Constat[]) => l.map((c) => <Case key={nomDe(i, c)} label={enTete(c.phrase)} valeur={coche(v, i, c)} changer={(x) => poser({ [nomDe(i, c)]: x })} />);
  const dabord = e.constats.filter((c) => premier(e, c));
  const ensuite = e.constats.filter((c) => !premier(e, c));
  return (
    <li className={`etape-scenario${e.ecart ? ' est-rouge' : ''}`} aria-label={`Geste ${i + 1}${e.garde ? '' : ', écarté'}`}>
      <span className="etape-rang" aria-hidden="true">{i + 1}</span>
      <div>
        <Case label={<>{e.qui && <strong>{e.qui} </strong>}{e.texte}.</>} valeur={e.garde} lecture={e.manque !== undefined} changer={(x) => ecarter(x ? sans.filter((n) => n !== i) : [...sans, i].sort((a, b) => a - b))} />
        {e.manque !== undefined && <p className="aide">Écarté avec le geste {e.manque + 1}, dont il a besoin.</p>}
        {e.garde && (
          <>
            {e.attentes.map((t) => <p key={t} className="aide">{enTete(t)}.</p>)}
            {e.ecart && <p className="obtenu">{e.ecart}</p>}
            {dabord.length > 0 && <div className="constats-geste" role="group" aria-label={`Ce qui doit rester vrai après le geste ${i + 1}`}>{cases(dabord)}</div>}
            {ensuite.length > 0 && <details className="suite"><summary>{dabord.length ? pluriel(ensuite.length, 'autre constat', 'autres constats') : pluriel(ensuite.length, 'constat')}<span className="sr"> du geste {i + 1}</span></summary><div className="constats-geste">{cases(ensuite)}</div></details>}
          </>
        )}
      </div>
    </li>
  );
}

const Ignores = ({ liste }: { liste: string[] }) => <Alerte titre="Ce que ces étapes ne reprennent pas"><ul>{liste.map((t) => <li key={t}>{t}</li>)}</ul></Alerte>;
