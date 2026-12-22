// Le jour de l'application : calendrier, filtres sur une période relative.
import { useQuery } from '@tanstack/react-query';
import { useSocle } from '../contexte';
import { instantVersLocal } from '../formats/dates';
import { cles } from '../outils';

/** Jour d'aujourd'hui dans le fuseau de l'application : horloge de l'essai, sinon maintenant. */
export function useAujourdhui(): string {
  const { api, publique, region } = useSocle();
  const essai = publique.auth.mode === 'essai';
  const horloge = useQuery({ queryKey: cles.essai('horloge'), queryFn: ({ signal }) => api.lireHorloge(signal), enabled: essai, staleTime: Infinity, retry: false });
  const instant = essai ? horloge.data?.instant : undefined;
  return (instantVersLocal(instant ?? new Date().toISOString(), region.fuseau) ?? new Date().toISOString()).slice(0, 10);
}
