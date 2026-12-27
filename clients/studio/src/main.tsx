import './styles';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from 'react-aria-components';
import { App } from './App';
import { ouvrirFlux } from './api/flux';
import { clientRequetes } from './api/requetes';
import { demarrerSeance } from './cadre/seance';
import './vues';

// Le contexte du Studio Web (droit, main) est lu avant le premier dessin : une fiche ne s'ouvre jamais en écriture
// pour se fermer ensuite.
await demarrerSeance();
createRoot(document.getElementById('studio')!).render(
  <I18nProvider locale="fr-FR"><QueryClientProvider client={clientRequetes}><App /></QueryClientProvider></I18nProvider>,
);
void ouvrirFlux();
