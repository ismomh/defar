// Dépôt d'un fichier dans le projet : il part au serveur, qui le contrôle, puis une opération le met en place.
import { useId, useState, type ReactNode } from 'react';
import { deposer, ErreurApi } from '../api/client';

export interface Depot { depot: string; nom: string }

/** Choix d'un fichier. Il est contrôlé dès qu'il est choisi ; `changer` reçoit le dépôt, ou null s'il est refusé. */
export function ChampFichier({ label, aide, erreur, sorte, module, accept, changer }: { label: string; aide?: ReactNode; erreur?: string | null; sorte: string; module: string; accept: string; changer: (d: Depot | null) => void }) {
  const id = useId();
  const [etat, setEtat] = useState<{ texte: string; refus?: boolean } | null>(null);
  const choisir = async (fichier: File | undefined) => {
    changer(null);
    if (!fichier) { setEtat(null); return; }
    setEtat({ texte: 'Contrôle du fichier…' });
    const corps = new FormData();
    corps.append('fichier', fichier);
    corps.append('sorte', sorte);
    corps.append('module', module);
    try {
      const d = await deposer<{ depot: string; chemin: string }>(corps);
      setEtat({ texte: 'Fichier contrôlé.' });
      changer({ depot: d.depot, nom: d.chemin.split('/').at(-1)! });
    } catch (e) {
      const trop = e instanceof ErreurApi && e.code === 'projet-trop-grand';
      setEtat({ refus: true, texte: trop ? 'Ce projet a atteint sa taille maximale : retirez un fichier devenu inutile, ou demandez à l\'administrateur de relever la limite.' : `${(e as Error).message}.`.replace(/\.\.$/, '.') });
    }
  };
  const refus = erreur ?? (etat?.refus ? etat.texte : null);
  return (
    <div className="champ">
      <label htmlFor={id} className="champ-label">{label}<span className="champ-requis"> (obligatoire)</span></label>
      <input id={id} type="file" accept={accept} className="champ-controle" aria-invalid={refus ? true : undefined} aria-describedby={`${id}-a`} onChange={(e) => void choisir(e.target.files?.[0])} />
      <p id={`${id}-a`} className="aide">{aide}{etat && !etat.refus && <span role="status"> {etat.texte}</span>}</p>
      {refus && <p className="champ-erreur" role="alert">{refus}</p>}
    </div>
  );
}
