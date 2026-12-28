// Ce qui a été supposé : chaque hypothèse se confirme ou se rejette, et le clavier passe à la suivante. La décision est
// celle de l'analyste ; elle reste visible, avec son motif.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { direEchec, ecrireEnFile } from '../../api/saisies';
import { Bouton, LigneAjouter, Marque, MenuActions, pluriel, Replie } from '../../atelier/base';
import { ChampEtiquettes, ChampTexte } from '../../atelier/champs';
import { confirmer, Fenetre, Formulaire, useLecture, useSaisie } from '../../atelier/saisie';
import { Partie } from '../../gabarits';
import { aTrancher, demandes, type Exigence, type Hypothese, type ScenarioCite } from '../../metier/besoin';
import { BESOIN, Traces, useConfier } from './commun';
import { Relier } from './Relier';

export function Hypotheses({ toutes, exigences, scenarios, visee, attente, ajouter }: { toutes: Hypothese[]; exigences: Exigence[]; scenarios: ScenarioCite[]; /** Désignée par l'adresse. */ visee: string | null; attente: number; ajouter: () => void }) {
  const [fenetre, setFenetre] = useState<{ quoi: 'modifier' | 'relier'; id: string } | null>(null);
  const { occupe: ecrit, saisir } = useSaisie(BESOIN);
  const confier = useConfier();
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
  useEffect(() => { if (visee) { zone.current?.querySelector<HTMLElement>(`[data-hypothese="${CSS.escape(visee)}"]`)?.scrollIntoView({ block: 'center' }); viser(visee); } }, [visee]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const meta = (h: Hypothese) => <>Proposée par {h.origine === 'assistant' ? 'l\'assistant' : 'l\'analyste'}{h.exigences.length > 0 && <> pour {h.exigences.map((id, i) => <span key={id}>{i > 0 && ', '}<a href={`#/besoin?exigence=${id}`}>{id}</a></span>)}</>}</>;
  /** Où elle est déjà appliquée : ce qu'il faudrait revoir si elle était fausse. */
  const appliquee = (h: Hypothese) => (h.elements.length > 0 || h.scenarios.length > 0) && <details className="traces"><summary>{h.elements.length ? `Appliquée par ${pluriel(h.elements.length, 'élément')}` : 'Aucun élément relié'}, {h.scenarios.length ? `vérifiée par ${pluriel(h.scenarios.length, 'scénario')}` : 'aucun scénario'}</summary><dl><Traces e={h} /></dl></details>;
  const supprimer = (h: Hypothese) => void confirmer({ titre: `Supprimer l'hypothèse ${h.id} ?`, element: BESOIN, op: { op: 'supprimerHypothese', identifiant: h.id }, sansUtilise: true, sansResumes: true, note: <><p>{h.texte}</p><p>Si elle est fausse, rejetez-la plutôt : la décision et son motif restent, et l'assistant ne la proposera plus.</p></> });
  const actions = (h: Hypothese) => [
    { libelle: h.confirmee || h.rejetee ? 'Choisir ses exigences…' : 'Modifier…', icone: 'crayon' as const, faire: () => setFenetre({ quoi: 'modifier', id: h.id }) },
    { libelle: 'Relier…', icone: 'schema' as const, faire: () => setFenetre({ quoi: 'relier', id: h.id }) },
    !h.confirmee && !h.rejetee && { libelle: 'Supprimer…', icone: 'corbeille' as const, danger: true, faire: () => supprimer(h) },
  ];
  const delierTout = (h: Hypothese) => void saisir({ operations: [...h.elements.map((x) => ({ op: 'delierExigence', identifiant: h.id, element: x.reference })), ...h.scenarios.map((s) => ({ op: 'delierExigence', identifiant: h.id, scenario: s.id }))] });
  const ouverte = fenetre && toutes.find((h) => h.id === fenetre.id);
  return (
    <div ref={zone}>
      <Partie id="hypotheses" titre="Hypothèses à trancher" compte={attente} ajouter={{ libelle: 'Ajouter une hypothèse', faire: ajouter }}>
        {enAttente.length > 0 && !fermee && <p className="aide touches">Au clavier, sur une hypothèse : <kbd>C</kbd> confirme, <kbd>R</kbd> rejette, les flèches passent à une autre.</p>}
        <ul className="hypotheses">
          {enAttente.map((h) => (
            <li key={h.id} className="hypothese" tabIndex={0} data-hypothese={h.id} aria-label={`Hypothèse ${h.id} : ${h.texte}`} aria-busy={occupe === h.id} onKeyDown={clavier(h)}>
              <div className="hypothese-tete"><p><span className="exigence-id">{h.id}</span> {h.texte}</p>{!fermee && <MenuActions compact sujet={`Hypothèse ${h.id}`} actions={actions(h)} />}</div>
              <p className="aide">{meta(h)}</p>
              {appliquee(h)}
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
          <Replie titre="Déjà tranchées" resume={`${tranchees.length}`} ouvert={tranchees.some((h) => h.id === visee || (h.rejetee && (h.elements.length > 0 || h.scenarios.length > 0)))}>
            <ul className="hypotheses">{tranchees.map((h) => (
              <li key={h.id} className="hypothese" tabIndex={-1} data-hypothese={h.id} aria-label={`Hypothèse ${h.id} : ${h.texte}`}>
                <div className="hypothese-tete"><p><span className="exigence-id">{h.id}</span> {h.texte} <Marque ton={h.rejetee ? 'retire' : 'ajoute'}>{h.rejetee ? 'Rejetée' : 'Confirmée'}</Marque></p>{!fermee && <MenuActions compact sujet={`Hypothèse ${h.id}`} actions={actions(h)} />}</div>
                <p className="aide">{meta(h)}{h.rejetee && h.motif && <> · Motif : {h.motif}</>}</p>
                {h.rejetee && (h.elements.length > 0 || h.scenarios.length > 0) && <p>Elle est rejetée, mais l'application l'applique encore : corrigez ce qui est cité, puis retirez les liens.</p>}
                {appliquee(h)}
                {h.rejetee && !fermee && <div className="gestes">{(h.elements.length > 0 || h.scenarios.length > 0) && <>{confier('Corriger', demandes.corriger(h), { sorte: 'hypothese', nom: h.id }).map((a) => <Bouton key={a.libelle} petit icone={a.icone} onPress={a.faire}>{a.libelle}<span className="sr"> {h.id}</span></Bouton>)}<Bouton petit isPending={ecrit} onPress={() => delierTout(h)}>C'est corrigé : retirer les liens<span className="sr"> de {h.id}</span></Bouton></>}<Bouton petit variante="nu" isPending={occupe === h.id} onPress={() => void trancher(h, 'confirmer')}>Confirmer malgré tout<span className="sr"> {h.id}</span></Bouton></div>}</li>
            ))}</ul>
          </Replie>
        )}
      </Partie>
      {ouverte && fenetre.quoi === 'relier' && <Relier quoi="l'hypothèse" e={ouverte} scenarios={scenarios} fermer={() => setFenetre(null)} />}
      {ouverte && fenetre.quoi === 'modifier' && <Modifier h={ouverte} exigences={exigences} fermer={() => setFenetre(null)} />}
    </div>
  );
}

/** Le texte tant qu'elle n'est pas tranchée : une décision porte sur les mots qu'on a lus. Ses exigences, toujours. */
function Modifier({ h, exigences, fermer }: { h: Hypothese; exigences: Exigence[]; fermer: () => void }) {
  const tranchee = h.confirmee || h.rejetee;
  return (
    <Fenetre titre={tranchee ? `Exigences que ${h.id} précise` : `Modifier l'hypothèse ${h.id}`} fermer={fermer}>
      <Formulaire sujet={`Hypothèse ${h.id}`} element={BESOIN} depart={{ texte: h.texte, exigences: h.exigences }} bouton="Enregistrer" fermer={fermer}
        controler={(v) => ({ texte: v.texte.trim() ? null : 'Dites ce que vous supposez.' })}
        op={(v) => ({ op: 'modifierHypothese', identifiant: h.id, changements: { ...(tranchee || v.texte.trim() === h.texte ? {} : { text: v.texte.trim() }), requirements: v.exigences } })}>
        {({ v, poser, erreurs }) => (
          <>
            {tranchee ? <p>{h.texte}</p> : <ChampTexte label="Hypothèse" type="zone" requis valeur={v.texte} erreur={erreurs.texte} changer={(texte) => poser({ texte })} />}
            <ChampEtiquettes label="Exigences qu'elle précise" valeurs={v.exigences} options={exigences.map((e) => ({ valeur: e.id, libelle: `${e.id} · ${e.texte}` }))} vide="Aucune" ajouter="Ajouter une exigence…" changer={(l) => poser({ exigences: l })} />
          </>
        )}
      </Formulaire>
    </Fenetre>
  );
}
