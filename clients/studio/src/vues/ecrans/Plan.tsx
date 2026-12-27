// Plan d'un écran par blocs, à côté de son rendu : une ligne se choisit, se déplace à la souris ou par Alt et les
// flèches, et se règle dessous. Chaque geste est une opération gardée par le composant attendu (metier/ecrans.ts).
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { saisir } from '../../api/saisies';
import type { Fiche } from '../../api/types';
import { BoutonIcone, LigneAjouter } from '../../atelier/base';
import { useLecture } from '../../atelier/saisie';
import { composantsDe, deplacerDUnCran, elementEcran, libelleDe, marquesDe, natureDe, planDeLEcran, recoit, sujetDe, surComposant, trouver, typeDe, type AvecChoix, type Composant, type Geste } from '../../metier/ecrans';
import { placer } from '../../../../../src/studio/client/plan-ecran.js';
import { choisir, fenetre } from './commun';

/** Envoie un geste et choisit le composant à sa nouvelle place. Un refus se lit dans l'état de la saisie. */
export function useGeste(f: Fiche) {
  const [occupe, setOccupe] = useState(false);
  const envoyer = async (c: Composant, g: Geste) => {
    if (occupe) return false;
    setOccupe(true);
    let vers: AvecChoix['choisir'];
    try {
      await saisir(elementEcran(f), (fiche) => { const r = surComposant(fiche ?? f, c.pointeur, typeDe(c)!, g); vers = r.choisir; return r; });
      if (vers !== undefined) choisir(f, vers);
      return true;
    } catch { return false; } finally { setOccupe(false); }
  };
  return { occupe, envoyer };
}

interface LigneDuPlan { c?: Composant; pointeur?: string; nature?: string; niveau: number; parent: string; groupe?: string }
const FEUILLES = ['champ', 'bouton', 'tableau'];
const RANGS = ['onglet', 'etape'];

export function Plan({ f, actuel, vus }: { f: Fiche; actuel: Composant | null; vus: Set<string> | null }) {
  const fermee = useLecture();
  const { envoyer } = useGeste(f);
  const liste = useRef<HTMLUListElement>(null);
  const suivre = useRef(false);
  const [glisse, setGlisse] = useState<Composant | null>(null);
  const [depot, setDepot] = useState<{ pointeur: string; ou: string } | null>(null);
  const tous = composantsDe(f);
  const lignes = planDeLEcran(tous) as LigneDuPlan[];
  const pointeur = actuel?.pointeur;
  // La ligne choisie reste en vue ; après un déplacement au clavier, elle garde le focus à sa nouvelle place.
  useEffect(() => {
    const l = pointeur && liste.current?.querySelector<HTMLElement>(`[data-composant="${CSS.escape(pointeur)}"]`);
    if (!l) return;
    const z = liste.current!;
    if (l.offsetTop < z.scrollTop || l.offsetTop + l.offsetHeight > z.scrollTop + z.clientHeight) z.scrollTop = l.offsetTop - z.clientHeight / 3;
    if (suivre.current) { suivre.current = false; l.querySelector('button')?.focus({ preventScroll: true }); }
  }, [pointeur, f]);

  const clavier = (e: KeyboardEvent<HTMLUListElement>) => {
    const l = (e.target as HTMLElement).closest<HTMLElement>('[data-composant]');
    if (!l || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (!e.altKey) {
      const toutes = [...liste.current!.querySelectorAll<HTMLElement>('[data-composant]')];
      toutes[toutes.indexOf(l) + (e.key === 'ArrowUp' ? -1 : 1)]?.querySelector('button')?.focus();
      return;
    }
    const c = trouver(f, l.dataset.composant);
    const geste = e.key === 'ArrowUp' ? 'monter' : 'descendre';
    if (fermee || !c || !deplacerDUnCran(tous, c.pointeur, geste)) return;
    void envoyer(c, { geste }).then((fait) => { if (fait) suivre.current = true; });
  };
  /** Place visée par une ligne glissée : dans un bloc, ou avant ou après une ligne ; un endroit impossible ne s'offre pas. */
  const vise = (e: DragEvent<HTMLElement>, cible: Composant) => {
    if (!glisse) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const nature = natureDe(glisse);
    const dedans = recoit(cible) && !RANGS.includes(nature) && (FEUILLES.includes(nature) || natureDe(cible) !== 'section');
    const ou = dedans ? 'debut' : e.clientY < r.top + r.height / 2 ? 'avant' : 'apres';
    const p = placer(tous, glisse.pointeur, cible.pointeur, ou) as any;
    return p.refus || p.surPlace ? null : ou;
  };
  const survoler = (e: DragEvent<HTMLElement>, cible: Composant) => {
    const ou = vise(e, cible);
    if (ou) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
    if (depot?.pointeur !== cible.pointeur || depot.ou !== ou) setDepot(ou ? { pointeur: cible.pointeur, ou } : null);
  };
  const lacher = (e: DragEvent<HTMLElement>, cible: Composant) => {
    const ou = vise(e, cible);
    const c = glisse;
    setGlisse(null);
    setDepot(null);
    if (!ou || !c) return;
    e.preventDefault();
    void envoyer(c, { geste: 'placer', cible: cible.pointeur, typeCible: typeDe(cible)!, ou });
  };
  const ajouter = () => fenetre.poser({ sorte: 'ajout', ecran: elementEcran(f) });
  return (
    <section className="plan" aria-labelledby="titre-plan">
      <div className="partie-tete"><h4 id="titre-plan">Plan de l'écran</h4><div className="gestes">{!fermee && <BoutonIcone nom="Ajouter à l'écran" icone="plus" onPress={ajouter} />}</div></div>
      {lignes.length ? (
        <ul className="plan-lignes" ref={liste} onKeyDown={clavier} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDepot(null); }}>
          {lignes.map((l, i) => {
            if (!l.c) return <li key={`g${i}`} className="plan-groupe" style={{ '--niveau': l.niveau } as object}>{l.groupe}</li>;
            const { c } = l;
            const t = libelleDe(c);
            const absent = vus !== null && !vus.has(c.pointeur);
            const evident = ['champ', 'bouton', 'section'].includes(l.nature!);
            return (
              <li key={c.pointeur} className={`plan-ligne est-${l.nature}${absent ? ' est-absent' : ''}`} style={{ '--niveau': Math.min(l.niveau, 5) } as object} data-composant={c.pointeur} data-depot={depot?.pointeur === c.pointeur ? depot.ou : undefined} draggable={!fermee}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', sujetDe(c)); setGlisse(c); }} onDragEnd={() => { setGlisse(null); setDepot(null); }} onDragOver={(e) => survoler(e, c)} onDrop={(e) => lacher(e, c)}>
                <button type="button" aria-current={c === actuel ? 'true' : undefined} onClick={() => choisir(f, c.pointeur)}>
                  {evident ? <span className="sr">{t.type} </span> : <small>{t.type} </small>}<span>{t.texte ?? (evident ? t.type : '')}</span>
                  {marquesDe(f, c).map((m) => <small key={m} className="plan-marque">{m}</small>)}
                  {absent && <span className="sr"> (pas montré à cette personne)</span>}
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p>Cet écran est vide : ajoutez une section, puis ses champs.</p>}
      {!fermee && <LigneAjouter faire={ajouter}>Ajouter…</LigneAjouter>}
      {!fermee && lignes.length > 1 && <p className="aide">Glissez une ligne pour la déplacer, ou Alt + ↑ ↓. Un clic sur l'écran la choisit aussi.</p>}
    </section>
  );
}
