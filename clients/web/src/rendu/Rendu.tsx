// Moteur de rendu des écrans : chaque nœud est une chaîne (HTML assaini) ou un composant du
// vocabulaire wf, dessiné par le composant enregistré sous son nom. Un composant inconnu ou de pure
// maquette a un rendu de repli discret : jamais une page cassée.
import { Component, type ComponentType, type ReactNode } from 'react';
import { useApplication } from '../contexte';
import { horsDeVue } from '../modele/modele';
import { useEcran } from './contexte';
import { Visee } from '../essai/pourquoi';
import { Html } from './html';
import { booleen, texte, type Composant, type Noeud } from './noeuds';

export type Dessin = ComponentType<{ c: Composant }>;

const registre = new Map<string, Dessin>();

/** Enregistre le dessin d'un composant (nom sans le préfixe wf-). */
export function enregistrer(dessins: Record<string, Dessin>): void {
  for (const [nom, dessin] of Object.entries(dessins)) registre.set(nom, dessin);
}

export const composantsConnus = (): string[] => [...registre.keys()];

/** Repli d'un composant inconnu : une mention discrète, puis son contenu s'il en a un. */
function Repli({ c }: { c: Composant }) {
  return (
    <div className="df-repli" data-composant={c.nom}>
      <span className="df-repli-mention">Composant « {c.nom} » non pris en charge</span>
      {c.contenu.length ? <Contenu noeuds={c.contenu} /> : null}
    </div>
  );
}

/** Une erreur dans le dessin d'un composant ne casse que lui. */
class Barriere extends Component<{ nom: string; children: ReactNode }, { casse: boolean }> {
  override state = { casse: false };

  static getDerivedStateFromError(): { casse: boolean } {
    return { casse: true };
  }

  override render(): ReactNode {
    if (this.state.casse) return <div className="df-repli" role="note"><span className="df-repli-mention">Le composant « {this.props.nom} » n'a pas pu être affiché</span></div>;
    return this.props.children;
  }
}

/** Chemin de l'enregistrement de l'écran que montre un composant ; null s'il n'en montre pas (colonnes d'un tableau, textes d'un calendrier). */
function cheminMontre(c: Composant): string | null {
  if (c.nom === 'calendar') return null;
  return (Array.isArray(c.attributs.bind) ? undefined : texte(c, 'bind')) ?? texte(c, 'relation') ?? null;
}

function RenduDeComposant({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const { conditions, entite, formulaire } = useEcran();
  if (booleen(c, 'hidden')) return null;
  // Condition d'affichage : masqué tant que la règle n'est pas connue vraie.
  const regle = texte(c, 'when');
  if (regle && conditions?.[regle] !== true) return <Visee c={c} cache />;
  // Ce que l'utilisateur n'a pas le droit de lire disparaît, au lieu de s'afficher vide.
  const chemin = cheminMontre(c);
  if (chemin && horsDeVue(meta, entite, chemin, [formulaire?.valeurs])) return <Visee c={c} cache />;
  const Dessin = registre.get(c.nom) ?? Repli;
  return <Visee c={c}><Barriere nom={c.nom}><Dessin c={c} /></Barriere></Visee>;
}

export function RenduDeNoeud({ noeud, bloc = false }: { noeud: Noeud; bloc?: boolean }) {
  if (noeud.type === 'texte') return <Html html={noeud.html} bloc={bloc} />;
  if (noeud.type === 'cellules') return <Html html={noeud.cellules.join(' · ')} bloc={bloc} />;
  return <RenduDeComposant c={noeud} />;
}

/** Dessine une suite de nœuds. `bloc` : les textes deviennent des paragraphes. */
export function Contenu({ noeuds, bloc = false }: { noeuds: Noeud[]; bloc?: boolean }) {
  return <>{noeuds.map((n, i) => <RenduDeNoeud key={i} noeud={n} bloc={bloc} />)}</>;
}

/** Texte brut d'un contenu fait de chaînes (libellé d'un bouton, d'une case). */
export function texteDeContenu(noeuds: Noeud[]): string {
  return noeuds.map((n) => (n.type === 'texte' ? n.html : n.type === 'cellules' ? n.cellules.join(' ') : '')).join(' ').replace(/<[^>]*>/g, '').trim();
}
