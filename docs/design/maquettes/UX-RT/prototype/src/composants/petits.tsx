import { Avatar, Tooltip } from 'antd';
import { EditOutlined, ClockCircleOutlined, CheckCircleOutlined, CloseCircleOutlined, ShoppingCartOutlined, InboxOutlined, CheckOutlined, MinusOutlined } from '@ant-design/icons';
import type { Attribut, Entite } from '../modele';
import * as f from '../format';

const ICONES: Record<string, any> = {
  brouillon: EditOutlined, attente: ClockCircleOutlined, validee: CheckCircleOutlined,
  refusee: CloseCircleOutlined, commandee: ShoppingCartOutlined, receptionnee: InboxOutlined,
};

// StatusBadge : icône + texte, jamais la couleur seule.
export function StatusBadge({ entite, valeur }: { entite: Entite; valeur: string }) {
  const e = entite.etats?.find((x) => x.cle === valeur);
  if (!e) return null;
  const Icone = ICONES[e.icone] ?? MinusOutlined;
  return (
    <span className={`df-etat df-ton-${e.ton}`}>
      <Icone aria-hidden />
      {e.libelle}
    </span>
  );
}

export function Personne({ nom, taille = 20, discret }: { nom: string; taille?: number; discret?: boolean }) {
  if (!nom) return <span className="df-vide">Non renseigné</span>;
  const h = f.teinte(nom);
  return (
    <span className="df-personne">
      <Avatar size={taille} style={{ background: `hsl(${h} 32% 42%)`, fontSize: taille * 0.45, flex: 'none' }}>{f.initiales(nom)}</Avatar>
      <span className={discret ? 'df-discret' : undefined}>{nom}</span>
    </span>
  );
}

// Repère discret de ce que le runtime ne sait pas encore faire.
export function Nouveau({ titre = 'Nouveau : le runtime ne le fait pas encore' }: { titre?: string }) {
  return (
    <Tooltip title={titre}>
      <span className="df-nouveau" aria-label={titre}>nouveau</span>
    </Tooltip>
  );
}

export function Valeur({ attribut, valeur, entite }: { attribut: Attribut; valeur: any; entite: Entite }) {
  if (valeur === undefined || valeur === null || valeur === '') return <span className="df-vide">Non renseigné</span>;
  switch (attribut.type) {
    case 'montant': return <span className="df-nombre">{f.montant(valeur)}</span>;
    case 'nombre': return <span className="df-nombre">{f.nombre(valeur)}</span>;
    case 'date': return <span className="df-nombre">{f.date(valeur)}</span>;
    case 'etat': return <StatusBadge entite={entite} valeur={valeur} />;
    case 'personne': return <Personne nom={valeur} />;
    case 'booleen': return valeur ? <span className="df-oui"><CheckOutlined aria-hidden /> Oui</span> : <span className="df-discret">Non</span>;
    case 'relation': return <a className="df-lien-relation" href="#" onClick={(e) => e.preventDefault()}>{valeur}</a>;
    default: return <>{String(valeur)}</>;
  }
}

export function Touche({ children }: { children: any }) {
  return <kbd className="df-touche">{children}</kbd>;
}
