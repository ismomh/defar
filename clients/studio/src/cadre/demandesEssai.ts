// Ce que l'application à l'essai peut demander au studio depuis « Pourquoi ? » (docs/conception-aider-l-analyste.md,
// section 4) : ouvrir une de ses pages, ou relire le brouillon qu'une correction vient de changer. Rien d'autre.
import { perimer } from '../api/requetes';

/** Traite la demande ; rend faux si le message n'en est pas une. L'appelant a vérifié la fenêtre et l'origine. */
export function repondreALEssai(m: MessageEvent): boolean {
  if (m.data?.defar === 'change') { void perimer(); return true; }
  if (m.data?.defar !== 'ouvrir' || typeof m.data.adresse !== 'string' || !m.data.adresse.startsWith('#/')) return false;
  location.hash = m.data.adresse;
  window.focus();
  m.ports[0]?.postMessage('ouvert');
  return true;
}

let ecoute: ((m: MessageEvent) => void) | null = null;
/** L'essai ouvert dans un autre onglet par cette page. */
export function ecouterLOnglet(onglet: Window, adresse: string) {
  if (ecoute) removeEventListener('message', ecoute);
  const origine = new URL(adresse).origin;
  ecoute = (m) => { if (m.source === onglet && m.origin === origine) repondreALEssai(m); };
  addEventListener('message', ecoute);
}
