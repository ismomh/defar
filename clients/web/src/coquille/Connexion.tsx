// Ouverture de session. Mode essai : choix d'un persona du jeu d'essai. Mode OIDC : renvoi vers le
// fournisseur d'identité (code d'autorisation avec PKCE).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Spin, Tag } from 'antd';
import { LoginOutlined, RightOutlined } from '@ant-design/icons';
import { estErreurApi } from '../api/client';
import { useSocle } from '../contexte';
import { cles } from '../outils';
import { perteDeSession } from '../session/fournisseur';
import { initiales } from '../rendu/Tableau';

export function Connexion() {
  const { api, fournisseur, publique } = useSocle();
  const nom = publique.label ?? publique.name;
  const essai = fournisseur.mode === 'essai';
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [expiree] = useState(() => perteDeSession.survenue);
  const personas = useQuery({ queryKey: cles.essai('personas'), queryFn: ({ signal }) => api.personas(signal), enabled: essai, staleTime: Infinity });
  document.title = `Connexion — ${nom}`;

  const connecter = async (persona?: string) => {
    setErreur(null);
    setEnvoi(true);
    perteDeSession.survenue = false;
    try {
      await fournisseur.connecter({ persona, retour: `${window.location.pathname}${window.location.search}` });
    } catch (e) {
      setErreur(e instanceof Error && e.message ? e.message : 'La connexion n\'a pas abouti.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <main className="df-connexion">
      <Card className="df-connexion-carte">
        <h1 className="df-connexion-titre">{nom}</h1>
        {expiree ? <Alert className="df-connexion-expiree" type="warning" showIcon title="Votre session a expiré" description="Reconnectez-vous pour reprendre là où vous en étiez ; une saisie non enregistrée a été perdue." /> : null}
        {essai ? (
          <>
            <p className="df-connexion-texte"><Tag color="gold">Mode essai</Tag> Choisissez le persona avec lequel essayer l'application.</p>
            {personas.isPending ? <div className="df-attente"><Spin /></div> : null}
            {personas.isError ? <Alert type="error" showIcon title="Les personas n'ont pas pu être lus" description={estErreurApi(personas.error) ? personas.error.detail : undefined} action={<Button size="small" onClick={() => void personas.refetch()}>Réessayer</Button>} /> : null}
            <ul className="df-personas">
              {Object.entries(personas.data ?? {}).map(([id, p]) => (
                <li key={id}>
                  <button type="button" className="df-persona" onClick={() => void connecter(id)} data-persona={id}>
                    <span className="df-persona-avatar" aria-hidden="true">{initiales(p.label.split(',')[0] ?? p.label)}</span>
                    <span className="df-persona-texte">
                      <span className="df-persona-nom">{p.label}</span>
                      <span className="df-discret">{p.roles.join(', ') || 'aucun rôle'}</span>
                    </span>
                    <RightOutlined className="df-discret" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="df-connexion-texte">Connectez-vous avec votre compte pour accéder à l'application.</p>
            <Button type="primary" size="large" block icon={<LoginOutlined />} loading={envoi} onClick={() => void connecter()}>Se connecter</Button>
          </>
        )}
        {erreur ? <Alert className="df-connexion-erreur" type="error" showIcon title={erreur} /> : null}
      </Card>
      {publique.version ? <p className="df-discret">Version {publique.version}</p> : null}
    </main>
  );
}
