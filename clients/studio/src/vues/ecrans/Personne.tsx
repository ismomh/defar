// « Vu par » : la personne du jeu d'essai pour qui l'écran est rendu.
import { ChampChoix } from '../../atelier/champs';
import { libellePersonne, type PersonneApercu } from './commun';

export const ChoixPersonne = ({ personnes, valeur, changer }: { personnes: PersonneApercu[]; valeur: string | null; changer: (id: string) => void }) => (
  <ChampChoix label="Vu par" valeur={valeur} options={personnes.map((p) => ({ valeur: p.id, libelle: libellePersonne(p), ...(p.visibles ? {} : { detail: 'N\'a pas accès à cet écran' }) }))} changer={changer} />
);
