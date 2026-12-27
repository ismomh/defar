// Page du studio : le cadre, et la vue de l'adresse. Une page pas encore refaite s'ouvre en entier dans l'ancien studio,
// à la même adresse (docs/refonte-studio-defar.md, décision R8) : jamais une page à moitié dans l'un et dans l'autre.
import { Component, lazy, Suspense, useEffect, useLayoutEffect, type ComponentType, type ReactNode } from 'react';
import { PAGES_REFAITES } from '../../../src/studio/refonte.js';
import { Silhouette, Vide } from './atelier/base';
import { useProjet } from './api/requetes';
import { message } from './api/etat';
import { apresLesSaisies } from './api/saisies';
import { adresseAncien, Cadre } from './cadre/Cadre';
import { useRoute } from './cadre/route';

/** Vues refaites, chargées à leur ouverture. */
const VUES: Record<string, ComponentType> = {};
export const inscrireVue = (nom: string, charger: () => Promise<{ default: ComponentType }>) => { VUES[nom] = lazy(charger); };

class Garde extends Component<{ children: ReactNode; cle: string }, { erreur: Error | null }> {
  override state = { erreur: null as Error | null };
  static getDerivedStateFromError(erreur: Error) { return { erreur }; }
  override componentDidUpdate(avant: { cle: string }) { if (avant.cle !== this.props.cle && this.state.erreur) this.setState({ erreur: null }); }
  override render() {
    if (!this.state.erreur) return this.props.children;
    return <div className="page"><Vide titre="Cette page n'a pas pu s'afficher" action={<button type="button" className="bouton est-simple" onClick={() => location.reload()}>Recharger la page</button>}><p>Vos saisies enregistrées sont dans le brouillon. Rechargez la page ; si cela recommence, ouvrez-la dans l'ancien studio.</p><p><a href={adresseAncien()}>Ouvrir dans l'ancien studio</a></p><p className="aide">{this.state.erreur.message}</p></Vide></div>;
  }
}

function Ailleurs() {
  // Une saisie qui part encore s'enregistre avant de quitter la page.
  useEffect(() => { void apresLesSaisies().then(() => location.replace(adresseAncien())); }, []);
  return <div className="page"><Silhouette annonce="Ouverture de la page…" /></div>;
}

export function App() {
  const r = useRoute();
  const { error, data } = useProjet();
  const element = JSON.stringify(r.element);
  // Une autre page commence en haut, sans le message de la précédente ; un lecteur d'écran entend son titre.
  useLayoutEffect(() => {
    message.poser((m) => (m?.ton === 'erreur' || !m ? null : m));
    document.getElementById('contenu')?.scrollTo(0, 0);
  }, [r.vue, element]);
  const Vue = (PAGES_REFAITES as string[]).includes(r.vue) ? VUES[r.vue] : undefined;
  if (!Vue) return <Ailleurs />;
  return (
    <Cadre>
      <Garde cle={r.adresse}>
        {error && !data ? <div className="page"><Vide titre="Le projet ne se lit pas"><p>{(error as Error).message}</p></Vide></div> : <Suspense fallback={<div className="page"><Silhouette /></div>}><Vue /></Suspense>}
      </Garde>
    </Cadre>
  );
}
