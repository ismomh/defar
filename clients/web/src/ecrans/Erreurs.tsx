// Pages d'erreur : accès refusé, introuvable, panne. Toujours une explication et une issue.
import { Button, Result } from 'antd';
import { useNavigate, useRouteError } from 'react-router';
import { ErreurApi, estErreurApi } from '../api/client';
import { adresses } from '../contexte';

export type SorteDErreur = 'refuse' | 'introuvable' | 'panne';

const TEXTES: Record<SorteDErreur, { statut: '403' | '404' | 'error'; titre: string; detail: string }> = {
  refuse: { statut: '403', titre: 'Accès refusé', detail: "Vous n'avez pas le droit de consulter cette page." },
  introuvable: { statut: '404', titre: 'Page introuvable', detail: "Cette page n'existe pas, ou elle ne vous est pas accessible." },
  panne: { statut: 'error', titre: 'Une erreur est survenue', detail: "La page n'a pas pu être affichée." },
};

export function sorteDe(erreur: unknown): SorteDErreur {
  if (estErreurApi(erreur)) {
    if (erreur.status === 403) return 'refuse';
    if (erreur.status === 404) return 'introuvable';
  }
  return 'panne';
}

export function PageDErreur({ sorte, detail, reessayer }: { sorte: SorteDErreur; detail?: string; reessayer?: () => void }) {
  const t = TEXTES[sorte];
  const naviguer = useNavigate();
  return (
    <Result
      className="df-erreur-de-page"
      status={t.statut}
      title={t.titre}
      subTitle={detail ?? t.detail}
      extra={[
        reessayer ? <Button key="reessayer" onClick={reessayer}>Réessayer</Button> : null,
        <Button key="accueil" type="primary" onClick={() => void naviguer(adresses.accueil)}>Revenir à l'accueil</Button>,
      ]}
    />
  );
}

/** Page affichée quand le dessin d'une route échoue : l'application reste utilisable. */
export function ErreurDeRoute() {
  const erreur = useRouteError();
  return <PageDErreur sorte={sorteDe(erreur)} detail={erreur instanceof ErreurApi ? erreur.detail : undefined} reessayer={() => window.location.reload()} />;
}
