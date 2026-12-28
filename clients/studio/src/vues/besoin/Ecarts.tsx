// « Ce que le besoin ne dit pas » : ce que le modèle contient sans qu'aucune exigence en parle. Un oubli du besoin, ou
// quelque chose que personne n'a demandé : seul l'analyste le sait.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appeler } from '../../api/client';
import type { Element } from '../../api/types';
import { Bouton, Replie } from '../../atelier/base';
import { useLecture } from '../../atelier/saisie';
import { Partie } from '../../gabarits';
import { referenceDe, type Exigence, type Hypothese } from '../../metier/besoin';
import { LienElement, useLibelleModule } from '../../metier/Liens';
import { Rattacher } from './Relier';

type Ecart = Element & { label: string; id?: string; holdout?: boolean };
interface Ecarts { fonctionnalites: Ecart[]; objets: Ecart[]; scenarios: Ecart[] }
const GROUPES = [['fonctionnalites', 'Fonctionnalités', 'la fonctionnalité'], ['objets', 'Objets', 'l\'objet'], ['scenarios', 'Scénarios', 'le scénario']] as const;
const VUS = 8;

export function CeQueLeBesoinNeDitPas({ exigences, hypotheses }: { exigences: Exigence[]; hypotheses: Hypothese[] }) {
  const { data } = useQuery({ queryKey: ['besoin-ecarts'], queryFn: () => appeler<Ecarts>('GET', '/api/besoin/ecarts'), enabled: exigences.length > 0 });
  const module = useLibelleModule();
  const fermee = useLecture();
  const [choisi, setChoisi] = useState<{ x: Ecart; quoi: string } | null>(null);
  if (!data || !exigences.length) return null;
  const total = GROUPES.reduce((n, [cle]) => n + data[cle].length, 0);
  const plusieurs = new Set(GROUPES.flatMap(([cle]) => data[cle].map((x) => x.module))).size > 1;
  const ligne = (x: Ecart, quoi: string) => <li key={x.id ?? `${x.module}:${x.nom}`}><span><LienElement element={x}>{x.label}</LienElement>{plusieurs && <small> {module(x.module)}</small>}{x.holdout && <small> tenu à l'écart</small>}</span>{!fermee && <Bouton petit onPress={() => setChoisi({ x, quoi })}>Rattacher…<span className="sr"> {x.label}</span></Bouton>}</li>;
  return (
    <Partie id="ecarts" titre="Ce que le besoin ne dit pas" compte={total} estVide={!total} vide="Rien : tout ce que le modèle contient répond à une exigence.">
      <p className="aide">Présent dans l'application, mais cité par aucune exigence : un oubli à écrire, ou quelque chose que personne n'a demandé.</p>
      {GROUPES.map(([cle, titre, quoi]) => data[cle].length > 0 && (
        <Replie key={cle} titre={titre} resume={`${data[cle].length}`} ouvert={total <= VUS}>
          <Liste lignes={data[cle].map((x) => ligne(x, quoi))} />
        </Replie>
      ))}
      {choisi && <Rattacher quoi={`${choisi.quoi} « ${choisi.x.label} »`} propose={`Ce que « ${choisi.x.label} » permet, en une phrase`} lien={choisi.x.id ? { scenario: choisi.x.id } : { element: referenceDe(choisi.x)! }} exigences={exigences} besoin={{ exigences, hypotheses }} fermer={() => setChoisi(null)} />}
    </Partie>
  );
}

function Liste({ lignes }: { lignes: React.ReactNode[] }) {
  const [tout, setTout] = useState(false);
  return <><ul className="lignes lignes-gestes">{tout ? lignes : lignes.slice(0, VUS)}</ul>{!tout && lignes.length > VUS && <Bouton petit variante="nu" onPress={() => setTout(true)}>Voir les {lignes.length - VUS} autres</Bouton>}</>;
}
