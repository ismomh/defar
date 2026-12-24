// Quitter la page pendant un traitement sur plusieurs dossiers l'arrête : on le demande d'abord.
import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import { App } from 'antd';

export const QUITTER_LE_TRAITEMENT = {
  title: 'Arrêter le traitement ?',
  content: "Quitter cette page arrête le traitement après le dossier en cours. Ce qui est déjà enregistré le reste.",
  okText: 'Arrêter et quitter',
  cancelText: 'Rester sur la page',
  okButtonProps: { danger: true },
};

/** Monté pendant un traitement, sauf à côté d'une fiche ouverte : le routeur n'admet qu'une garde, et la fiche a la sienne. */
export function GardeDuTraitement() {
  const { modal } = App.useApp();
  const bloqueur = useBlocker(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (bloqueur.state !== 'blocked') return undefined;
    const fenetre = modal.confirm({ ...QUITTER_LE_TRAITEMENT, onOk: () => bloqueur.proceed(), onCancel: () => bloqueur.reset() });
    return () => fenetre.destroy();
  }, [bloqueur, modal]);
  return null;
}
