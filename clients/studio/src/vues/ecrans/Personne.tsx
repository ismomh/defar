// « Vu par » : la personne du jeu d'essai pour qui l'écran est rendu.
import { ChampChoix } from '../../atelier/champs';
import { libellePersonne, type PersonneApercu } from './commun';

export const ChoixPersonne = ({ personnes, valeur, changer, label = 'Vu par', sansTitre }: { personnes: PersonneApercu[]; valeur: string | null; changer: (id: string) => void; label?: string; /** Dans une barre : le choix dit lui-même « Vu par ». */ sansTitre?: boolean }) => (
  <ChampChoix label={label} labelCache={sansTitre} valeur={valeur} options={personnes.map((p) => ({ valeur: p.id, libelle: sansTitre ? `Vu par ${libellePersonne(p)}` : libellePersonne(p), ...(p.visibles ? {} : { detail: 'N\'a pas accès à cet écran' }) }))} changer={changer} />
);
