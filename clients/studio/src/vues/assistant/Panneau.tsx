// L'assistant à côté de la page ouverte : on lui écrit sans la quitter.
import { useEffect, useRef } from 'react';
import { BoutonIcone } from '../../atelier/base';
import { aller } from '../../cadre/route';
import { assistantOuvert } from '../../metier/assistant';
import { Conversation } from './Conversation';

export default function PanneauAssistant() {
  // Le focus revient où il était : le bouton du menu Actions qui a ouvert l'assistant.
  const origine = useRef(document.activeElement as HTMLElement | null);
  const fermer = () => { assistantOuvert.poser(false); requestAnimationFrame(() => (origine.current?.isConnected && origine.current !== document.body ? origine.current : document.querySelector<HTMLElement>('main h1, main h2'))?.focus()); };
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.voile, .surface-flottante')) { e.preventDefault(); fermer(); } };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  });
  return (
    <aside className="panneau" aria-label="Assistant">
      <div className="panneau-tete"><div className="panneau-titre"><p className="aide">À côté de la page</p><h2>Assistant</h2></div><BoutonIcone nom="Ouvrir en pleine page" icone="ouvrir" onPress={() => { assistantOuvert.poser(false); aller('#/assistant'); }} /><BoutonIcone nom="Fermer l'assistant" icone="fermer" onPress={fermer} /></div>
      <div className="panneau-corps"><Conversation focus /></div>
    </aside>
  );
}
