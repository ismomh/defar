// Page du studio : le cadre, et la vue de l'adresse.
import { Component, lazy, Suspense, useLayoutEffect, type ComponentType, type ReactNode } from 'react';
import { Bouton, Silhouette, Vide } from './atelier/base';
import { useProjet } from './api/requetes';
import { message } from './api/etat';
import { defaire } from './api/saisies';
import { Cadre } from './cadre/Cadre';
import { useRoute } from './cadre/route';

/** Vues, chargées à leur ouverture. */
const VUES: Record<string, ComponentType> = {};
export const inscrireVue = (nom: string, charger: () => Promise<{ default: ComponentType }>) => { VUES[nom] = lazy(charger); };

class Garde extends Component<{ children: ReactNode; cle: string }, { erreur: Error | null }> {
  override state = { erreur: null as Error | null };
  static getDerivedStateFromError(erreur: Error) { return { erreur }; }
  override componentDidUpdate(avant: { cle: string }) { if (avant.cle !== this.props.cle && this.state.erreur) this.setState({ erreur: null }); }
  override render() {
    if (!this.state.erreur) return this.props.children;
    // Une saisie peut avoir rendu le modèle illisible pour cette page : on en revient d'ici, sans chercher où l'annuler.
    const revenir = async () => { if (await defaire('annuler')) location.reload(); };
    return (
      <div className="page"><Vide titre="Cette page n'a pas pu s'afficher" action={<div className="gestes"><Bouton variante="principal" icone="annuler" onPress={() => void revenir()}>Annuler ma dernière saisie</Bouton><Bouton onPress={() => location.reload()}>Recharger la page</Bouton><a href="#/anomalies">Voir les anomalies</a></div>}>
        <p>Si cela vient de votre dernière saisie, annulez-la : tout le reste est gardé dans le brouillon.</p>
        <details className="technique"><summary>Détail technique</summary><p>{this.state.erreur.message}</p></details>
      </Vide></div>
    );
  }
}

/** Une adresse mal recopiée, ou d'une page qui n'existe plus : le dire plutôt que montrer une autre page. */
inscrireVue('inconnue', () => Promise.resolve({ default: () => <div className="page"><Vide titre="Cette adresse ne mène à aucune page" action={<a href="#/">Aller à l'accueil</a>}><p>Le menu et la recherche mènent à toutes les pages du projet.</p></Vide></div> }));

export function App() {
  const r = useRoute();
  const { error, data } = useProjet();
  const element = JSON.stringify(r.element);
  // Une autre page commence en haut, sans le message de la précédente ; un lecteur d'écran entend son titre.
  useLayoutEffect(() => {
    message.poser((m) => (m?.ton === 'erreur' || !m ? null : m));
    document.getElementById('contenu')?.scrollTo(0, 0);
  }, [r.vue, element]);
  const Vue = VUES[r.vue] ?? VUES.accueil!;
  return (
    <Cadre>
      <Garde cle={r.adresse}>
        {error && !data ? <div className="page"><Vide titre="Le projet ne se lit pas"><p>{(error as Error).message}</p></Vide></div> : <Suspense fallback={<div className="page"><Silhouette /></div>}><Vue /></Suspense>}
      </Garde>
    </Cadre>
  );
}
