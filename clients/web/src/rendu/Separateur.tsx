// Bord que l'on tire pour régler une largeur : à la souris, au doigt ou aux flèches (motif ARIA « window splitter »).
import type { KeyboardEvent, PointerEvent } from 'react';

interface Proprietes {
  nom: string;
  /** Largeur courante de la zone réglée, et ses bornes, en pixels. La zone est à droite du bord, sauf `aGauche`. */
  largeur: number;
  min: number;
  max: number;
  aGauche?: boolean;
  /** Pendant le geste. */
  regler(largeur: number): void;
  /** Geste fini : la largeur est à garder. */
  finir(largeur: number): void;
}

const PAS = 24;

export function Separateur({ nom, largeur, min, max, aGauche = false, regler, finir }: Proprietes) {
  const borner = (l: number) => Math.round(Math.min(Math.max(l, min), max));
  const sens = aGauche ? -1 : 1;
  const saisir = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const bord = e.currentTarget;
    const depart = e.clientX;
    let derniere = largeur;
    const suivre = (m: globalThis.PointerEvent) => { derniere = borner(largeur + sens * (depart - m.clientX)); regler(derniere); };
    const lacher = () => {
      bord.removeEventListener('pointermove', suivre);
      bord.removeEventListener('lostpointercapture', lacher);
      finir(derniere);
    };
    bord.setPointerCapture(e.pointerId);
    bord.addEventListener('pointermove', suivre);
    bord.addEventListener('lostpointercapture', lacher);
  };
  const auClavier = (e: KeyboardEvent) => {
    const vers = { ArrowLeft: largeur + sens * PAS, ArrowRight: largeur - sens * PAS, Home: max, End: min }[e.key];
    if (vers === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    finir(borner(vers));
  };
  return (
    <div
      className={aGauche ? 'df-separateur df-separateur-a-droite' : 'df-separateur'}
      role="separator"
      aria-orientation="vertical"
      aria-label={nom}
      aria-valuenow={Math.round(largeur)}
      aria-valuemin={min}
      aria-valuemax={Math.round(max)}
      tabIndex={0}
      onPointerDown={saisir}
      onKeyDown={auClavier}
    />
  );
}
