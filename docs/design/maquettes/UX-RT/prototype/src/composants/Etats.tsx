// États génériques : erreur réseau, accès refusé, données partielles, squelette de fiche.
// Chaque état dit ce qui s'est passé, ce qui est sûr (« rien n'a été modifié »), et propose une seule suite.
import { Alert, Button, Skeleton } from 'antd';
import { DisconnectOutlined, LockOutlined, ReloadOutlined, ArrowLeftOutlined } from '@ant-design/icons';

export type Simulation = 'normal' | 'chargement' | 'vide' | 'reseau' | 'session' | 'refuse' | 'partiel';
export const SIMULATIONS: { value: Simulation; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'chargement', label: 'Premier chargement' },
  { value: 'vide', label: 'Liste vide' },
  { value: 'reseau', label: 'Erreur réseau' },
  { value: 'session', label: 'Session expirée' },
  { value: 'refuse', label: 'Accès refusé' },
  { value: 'partiel', label: 'Données partielles' },
];

export function EtatErreur({ type, quoi, reessayer, enCours, retour }: { type: 'reseau' | 'refuse'; quoi: string; reessayer?: () => void; enCours?: boolean; retour?: () => void }) {
  if (type === 'refuse') return (
    <div className="df-etat-erreur" role="alert">
      <LockOutlined className="df-etat-vide-icone" aria-hidden />
      <div className="df-etat-vide-titre">Vous n’avez pas accès à {quoi}</div>
      <p className="df-discret">Votre rôle ne permet pas de la consulter. Si vous en avez besoin pour votre travail, demandez l’accès à votre responsable ou à l’administrateur de l’application.</p>
      {retour && <Button icon={<ArrowLeftOutlined />} onClick={retour}>Retour à la liste</Button>}
    </div>
  );
  return (
    <div className="df-etat-erreur" role="alert">
      <DisconnectOutlined className="df-etat-vide-icone" aria-hidden />
      <div className="df-etat-vide-titre">Impossible de charger {quoi}</div>
      <p className="df-discret">Le serveur ne répond pas : la connexion a peut-être été interrompue. Rien n’a été modifié.</p>
      <Button type="primary" icon={<ReloadOutlined />} loading={enCours} onClick={reessayer}>Réessayer</Button>
    </div>
  );
}

export function BandeauPartiel({ texte, reessayer }: { texte: string; reessayer: () => void }) {
  return (
    <Alert className="df-bandeau-partiel" type="warning" showIcon role="status"
      title={<span><b>Affichage partiel.</b> {texte}</span>}
      action={<Button size="small" icon={<ReloadOutlined />} onClick={reessayer}>Réessayer</Button>} />
  );
}

// Squelette de fiche : mêmes blocs et mêmes hauteurs que la fiche réelle (surtitre, titre, actions, propriétés).
export function SqueletteFiche() {
  return (
    <div className="df-fiche df-squelette-fiche" aria-busy="true" aria-label="Chargement de la fiche">
      <Skeleton.Input active size="small" style={{ width: 160, height: 14 }} />
      <Skeleton.Input active style={{ width: 320, height: 22, marginTop: 10 }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}><Skeleton.Button active /><Skeleton.Button active /></div>
      <div style={{ marginTop: 24, display: 'grid', gridTemplateColumns: '160px 1fr', rowGap: 14 }}>
        {Array.from({ length: 7 }).map((_, i) => [<Skeleton.Input key={'l' + i} active size="small" style={{ width: 90, height: 12 }} />, <Skeleton.Input key={'v' + i} active size="small" style={{ width: 80 + ((i * 37) % 120), height: 12 }} />])}
      </div>
    </div>
  );
}
