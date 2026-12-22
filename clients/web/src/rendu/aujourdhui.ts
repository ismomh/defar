// Le jour de l'application : calendrier, filtres sur une période relative.
import { useQuery } from '@tanstack/react-query';
import { useSocle } from '../contexte';
import { instantVersLocal } from '../formats/dates';
import { cles } from '../outils';

/** Ancienneté en jours de calendrier : « depuis aujourd'hui », « depuis 1 jour », « depuis 5 jours ». */
export function anciennete(instant: string, aujourdhui: string, fuseau: string): string {
  const jour = instantVersLocal(instant, fuseau)?.slice(0, 10);
  const jours = jour ? Math.round((Date.parse(aujourdhui) - Date.parse(jour)) / 86_400_000) : 0;
  return jours <= 0 ? "depuis aujourd'hui" : `depuis ${jours} jour${jours > 1 ? 's' : ''}`;
}

/** Jour d'aujourd'hui dans le fuseau de l'application : horloge de l'essai, sinon maintenant. */
export function useAujourdhui(): string {
  const { api, publique, region } = useSocle();
  const essai = publique.auth.mode === 'essai';
  const horloge = useQuery({ queryKey: cles.essai('horloge'), queryFn: ({ signal }) => api.lireHorloge(signal), enabled: essai, staleTime: Infinity, retry: false });
  const instant = essai ? horloge.data?.instant : undefined;
  return (instantVersLocal(instant ?? new Date().toISOString(), region.fuseau) ?? new Date().toISOString()).slice(0, 10);
}
