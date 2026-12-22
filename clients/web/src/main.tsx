// Point d'entrée du client web générique.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme/polices.css';
import './styles.css';
import { App } from './App';

createRoot(document.getElementById('racine')!).render(<StrictMode><App /></StrictMode>);
