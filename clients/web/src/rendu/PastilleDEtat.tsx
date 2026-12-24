// Pastille d'un état de workflow, dans une fiche, une liste ou la fenêtre « Aller à ».
import type { ReactNode } from 'react';
import { CheckCircleOutlined, ClockCircleOutlined, CloseCircleOutlined, EditOutlined, LockOutlined, PlayCircleOutlined } from '@ant-design/icons';
import type { Reference } from '../api/types';
import { useApplication } from '../contexte';
import { tonDEtat, workflowDeLEtat, type TonDEtat } from '../modele/modele';
import { texteDeValeur } from '../modele/valeurs';

/** Un ton se lit à l'icône autant qu'à la couleur. */
const ICONES_DE_TON: Record<TonDEtat, ReactNode> = {
  neutre: <EditOutlined aria-hidden />, attente: <ClockCircleOutlined aria-hidden />, succes: <CheckCircleOutlined aria-hidden />,
  refus: <CloseCircleOutlined aria-hidden />, clos: <LockOutlined aria-hidden />, cours: <PlayCircleOutlined aria-hidden />,
};

/** Pastille d'un état de workflow, colorée d'après le rôle de l'état dans le workflow. */
export function PastilleDEtat({ entite, attribut, code }: { entite: Reference | null; attribut: string; code: unknown }) {
  const { meta } = useApplication();
  if (typeof code !== 'string' || code === '') return <span className="df-vide">—</span>;
  const workflow = workflowDeLEtat(meta, entite, attribut);
  const membre = entite ? meta.entities[entite]?.members[attribut] : undefined;
  const libelle = texteDeValeur(meta, membre ?? null, code, { langue: 'fr', fuseau: 'UTC', devise: null });
  const ton = workflow ? tonDEtat(workflow, code) : 'neutre';
  return <span className={`df-etat df-ton-${ton}`}>{workflow ? ICONES_DE_TON[ton] : null}{libelle}</span>;
}
