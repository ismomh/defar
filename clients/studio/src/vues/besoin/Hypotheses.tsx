// Ce qui a été supposé : chaque hypothèse se confirme ou se rejette, et le clavier passe à la suivante. La décision est
// celle de l'analyste ; elle reste visible, avec son motif.
import { useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { direEchec, ecrireEnFile } from '../../api/saisies';
import { Bouton, LigneAjouter, Marque, Replie } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { useLecture } from '../../atelier/saisie';
import { Partie } from '../../gabarits';
import { aTrancher, type Hypothese } from '../../metier/besoin';
import { EtatCite, LienScenario } from './Exigence';

export function Hypotheses({ toutes, attente, ajouter }: { toutes: Hypothese[]; attente: number; ajouter: () => void }) {
  const fermee = useLecture();
  const [rejet, setRejet] = useState<{ id: string; motif: string } | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const zone = useRef<HTMLDivElement>(null);
  const enAttente = aTrancher(toutes);
  const tranchees = toutes.filter((h) => !enAttente.includes(h));
  // Sans attendre quand l'hypothèse est là : une touche tapée juste après une flèche ne doit pas agir sur la précédente.
  const viser = (id?: string) => {
    const cible = () => zone.current?.querySelector<HTMLElement>(id ? `[data-hypothese="${id}"]` : '[data-fin]');
    if (cible()) cible()!.focus(); else requestAnimationFrame(() => cible()?.focus());
  };
  const rejeter = (h: Hypothese) => { flushSync(() => setRejet({ id: h.id, motif: '' })); zone.current?.querySelector<HTMLElement>('.rejet input')?.focus(); };
  const trancher = async (h: Hypothese, geste: 'confirmer' | 'rejeter', motif = '') => {
    if (occupe) return;
    const i = enAttente.findIndex((x) => x.id === h.id);
    const suivante = enAttente[i + 1] ?? enAttente[i - 1];
    setOccupe(h.id);
    try {
      await ecrireEnFile(`/api/hypotheses/${encodeURIComponent(h.id)}/${geste}`, motif.trim() ? { motif: motif.trim() } : {});
      setRejet(null);
      if (i >= 0) viser(suivante?.id);
    } catch (e) { direEchec('La décision n\'est pas enregistrée')(e); } finally { setOccupe(null); }
  };
  // Les touches n'agissent que sur l'hypothèse qui a le focus elle-même, jamais pendant une saisie.
  const clavier = (h: Hypothese) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey || fermee) return;
    const i = enAttente.findIndex((x) => x.id === h.id);
    const touche = e.key.toLowerCase();
    if (touche === 'c') { e.preventDefault(); void trancher(h, 'confirmer'); } else if (touche === 'r') { e.preventDefault(); rejeter(h); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); viser(enAttente[i + (e.key === 'ArrowDown' ? 1 : -1)]?.id ?? h.id); }
  };
  const meta = (h: Hypothese) => <>{[`Proposée par ${h.origine === 'assistant' ? 'l\'assistant' : 'l\'analyste'}`, h.exigences.length && `pour ${h.exigences.join(', ')}`].filter(Boolean).join(' ')}{h.scenarios.map((s) => <span key={s.id}> · <LienScenario s={s} /> <EtatCite s={s} /></span>)}</>;
  return (
    <div ref={zone}>
      <Partie id="hypotheses" titre="Hypothèses à trancher" compte={attente} ajouter={{ libelle: 'Ajouter une hypothèse', faire: ajouter }}>
        {enAttente.length > 0 && !fermee && <p className="aide touches">Au clavier, sur une hypothèse : <kbd>C</kbd> confirme, <kbd>R</kbd> rejette, les flèches passent à une autre.</p>}
        <ul className="hypotheses">
          {enAttente.map((h) => (
            <li key={h.id} className="hypothese" tabIndex={0} data-hypothese={h.id} aria-label={`Hypothèse ${h.id} : ${h.texte}`} aria-busy={occupe === h.id} onKeyDown={clavier(h)}>
              <p><span className="exigence-id">{h.id}</span> {h.texte}</p>
              <p className="aide">{meta(h)}</p>
              {rejet?.id === h.id ? (
                <form className="rejet" onSubmit={(e) => { e.preventDefault(); void trancher(h, 'rejeter', rejet.motif); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setRejet(null); viser(h.id); } }}>
                  <ChampTexte label={`Pourquoi rejeter ${h.id} ?`} valeur={rejet.motif} invite="Ce cas n'existe pas dans le service" aide="Facultatif : le motif est gardé avec l'hypothèse." changer={(motif) => setRejet({ id: h.id, motif })} />
                  <div className="gestes"><Bouton type="submit" petit variante="principal" isPending={occupe === h.id}>Rejeter</Bouton><Bouton petit variante="nu" onPress={() => { setRejet(null); viser(h.id); }}>Annuler</Bouton></div>
                </form>
              ) : !fermee && <div className="gestes"><Bouton petit icone="coche" isPending={occupe === h.id} onPress={() => void trancher(h, 'confirmer')}>Confirmer<span className="sr"> {h.id}</span></Bouton><Bouton petit variante="nu" onPress={() => rejeter(h)}>Rejeter…<span className="sr"> {h.id}</span></Bouton></div>}
            </li>
          ))}
        </ul>
        {!enAttente.length && <p className="aide" tabIndex={-1} data-fin>{toutes.length ? 'Tout est tranché.' : 'Aucune hypothèse : rien n\'a été supposé.'}</p>}
        {!fermee && <LigneAjouter faire={ajouter}>Ajouter une hypothèse…</LigneAjouter>}
        {tranchees.length > 0 && (
          <Replie titre="Déjà tranchées" resume={`${tranchees.length}`}>
            <ul className="hypotheses">{tranchees.map((h) => (
              <li key={h.id} className="hypothese"><p><span className="exigence-id">{h.id}</span> {h.texte} <Marque ton={h.rejetee ? 'retire' : 'ajoute'}>{h.rejetee ? 'Rejetée' : 'Confirmée'}</Marque></p>
                <p className="aide">{meta(h)}{h.rejetee && h.motif && <> · Motif : {h.motif}</>}</p>
                {h.rejetee && !fermee && <div className="gestes"><Bouton petit variante="nu" isPending={occupe === h.id} onPress={() => void trancher(h, 'confirmer')}>Confirmer malgré tout<span className="sr"> {h.id}</span></Bouton></div>}</li>
            ))}</ul>
          </Replie>
        )}
      </Partie>
    </div>
  );
}
