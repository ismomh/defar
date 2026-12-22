// En tête de « Mes tâches » : les personnes que l'utilisateur remplace aujourd'hui (maquette UX-I, « Je remplace »).
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { Button } from 'antd';
import { adresses, useApplication, useSocle } from '../contexte';
import { formaterDate } from '../formats/dates';
import { cles } from '../outils';

/** Nombre de remplacements lus d'un coup : ceux d'une personne tiennent sur une page. */
export const TAILLE_DES_MIENS = 200;

/** Remplacements donnés et reçus par l'utilisateur ; rien n'est demandé si aucun circuit n'admet de remplaçant. */
export function useMesRemplacements(actif = true) {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  return useQuery({
    queryKey: cles.remplacements(cle, 'miens', 1),
    queryFn: ({ signal }) => api.remplacements({ size: TAILLE_DES_MIENS }, signal),
    enabled: actif && meta.replacements !== undefined,
  });
}

export function BandeauDesRemplacements() {
  const { meta, session } = useApplication();
  const naviguer = useNavigate();
  const { data } = useMesRemplacements();
  const enCours = meta.replacements ? (data?.items ?? []).filter((x) => x.status === 'active' && x.replacement.login === session.login) : [];
  if (!enCours.length) return null;
  return (
    <section className="df-remplace" aria-label="Personnes que vous remplacez">
      {enCours.map((x) => <p key={x.id}>Vous remplacez <strong>{x.absent.label}</strong> jusqu'au {formaterDate(x.to)}.</p>)}
      <Button size="small" onClick={() => void naviguer(adresses.mesRemplacements)}>Voir mes remplacements</Button>
    </section>
  );
}
