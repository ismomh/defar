// Une exigence : son texte, ce qui la réalise, ce qui la vérifie ; relier et délier d'un geste.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { appeler } from '../../api/client';
import type { Element } from '../../api/types';
import { Bouton, BoutonIcone, LigneAjouter, Marque, pluriel, sansAccents } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { Fenetre, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { elementDuScenario, etatCite, libelleCite, referenceDe, SORTES_LIABLES, VERDICTS, type Exigence, type ScenarioCite } from '../../metier/besoin';
import { LienElement, useLibelleModule } from '../../metier/Liens';

export const BESOIN: Element = { sorte: 'besoin' };

export const EtatCite = ({ s }: { s: ScenarioCite }) => { const etat = etatCite(s); return <small className={etat === 'rouge' || etat === 'introuvable' ? 'est-rouge' : etat === 'vert' ? 'est-vert' : undefined}>{[etat, s.holdout && 'tenu à l\'écart'].filter(Boolean).join(', ')}</small>; };
export const LienScenario = ({ s }: { s: ScenarioCite }) => { const e = elementDuScenario(s); return e ? <LienElement element={e}>{s.label}</LienElement> : <>{s.label}</>; };

export function LigneExigence({ e, scenarios, ouvrir = false }: { e: Exigence; scenarios: ScenarioCite[]; ouvrir?: boolean }) {
  const [ouverte, setOuverte] = useState(ouvrir || e.verdict === 'non couverte' || e.verdict === 'en échec');
  const fermee = useLecture();
  const { occupe, saisir } = useSaisie(BESOIN);
  const [relier, setRelier] = useState(false);
  const op = (changements: Record<string, unknown>) => ({ op: 'modifierExigence', identifiant: e.id, changements });
  const delier = (quoi: Record<string, string>) => void saisir({ op: 'delierExigence', identifiant: e.id, ...quoi });
  const retirer = (nom: string, quoi: Record<string, string>) => !fermee && <BoutonIcone petit nom={`Délier ${nom} de ${e.id}`} icone="fermer" isDisabled={occupe} onPress={() => delier(quoi)} />;
  return (
    <li className="exigence" aria-label={`Exigence ${e.id}`} data-exigence={e.id}>
      <div className="exigence-tete">
        <span className="exigence-id">{e.id}</span>
        <Propriete seul type="zone" label={`Texte de ${e.id}`} valeur={e.texte} requis op={(text) => op({ text })} />
        <Marque ton={VERDICTS[e.verdict].ton}>{VERDICTS[e.verdict].libelle}</Marque>
      </div>
      <details className="traces" open={ouverte} onToggle={(ev) => setOuverte(ev.currentTarget.open)}>
        <summary>{e.elements.length ? `Réalisée par ${pluriel(e.elements.length, 'élément')}` : 'Rien ne la réalise encore'}, {e.scenarios.length ? `vérifiée par ${pluriel(e.scenarios.length, 'scénario')}` : 'aucun scénario ne la vérifie'}{e.note && ' · note'}</summary>
        {ouverte && (
          <><dl>
            {e.elements.length > 0 && <div><dt>Réalisée par</dt><dd><ul>{e.elements.map((x) => { const libelle = libelleCite(x.libelle); return <li key={x.reference}>{x.element ? <LienElement element={x.element}>{libelle}</LienElement> : libelle}{retirer(libelle, { element: x.reference })}</li>; })}</ul></dd></div>}
            {e.scenarios.length > 0 && <div><dt>Vérifiée par</dt><dd><ul>{e.scenarios.map((s) => <li key={s.id}><LienScenario s={s} /> <EtatCite s={s} />{retirer(s.label, { scenario: s.id })}</li>)}</ul></dd></div>}
            <div><dt>Note</dt><dd><Propriete seul label={`Note de ${e.id}`} valeur={e.note} invite="Ajouter une note" op={(note) => op({ note })} /></dd></div>
          </dl>
          {!fermee && <LigneAjouter faire={() => setRelier(true)}>Relier<span className="sr"> l'exigence {e.id}</span>…</LigneAjouter>}</>
        )}
      </details>
      {relier && <Relier e={e} scenarios={scenarios} fermer={() => setRelier(false)} />}
    </li>
  );
}

/** Une seule recherche pour ce qui réalise et ce qui vérifie ; la fenêtre reste ouverte pour en relier plusieurs. */
function Relier({ e, scenarios, fermer }: { e: Exigence; scenarios: ScenarioCite[]; fermer: () => void }) {
  const [texte, setTexte] = useState('');
  const [demande, setDemande] = useState('');
  const module = useLibelleModule();
  const { occupe, saisir } = useSaisie(BESOIN);
  useEffect(() => { const h = window.setTimeout(() => setDemande(texte.trim()), 150); return () => window.clearTimeout(h); }, [texte]);
  const { data, error } = useQuery({ queryKey: ['recherche', demande], queryFn: () => appeler<any>('GET', `/api/modele/recherche?q=${encodeURIComponent(demande)}`), enabled: Boolean(demande), placeholderData: (avant: any) => (demande ? avant : undefined) });
  const elements: (Element & { label?: string; ref: string })[] = demande ? (data?.resultats ?? []).map((x: Element) => ({ ...x, ref: referenceDe(x) })).filter((x: any) => x.ref && !e.elements.some((y) => y.reference === x.ref)).slice(0, 12) : [];
  const mots = sansAccents(demande).split(' ');
  const libres = scenarios.filter((s) => !e.scenarios.some((x) => x.id === s.id) && mots.every((m) => sansAccents(s.label).includes(m))).slice(0, 12);
  const lier = (quoi: Record<string, string>) => void saisir({ op: 'lierExigence', identifiant: e.id, ...quoi });
  const ligne = (cle: string, nom: string, detail: string, quoi: Record<string, string>) => <li key={cle}><span>{nom} <small>{detail}</small></span><Bouton petit isDisabled={occupe} onPress={() => lier(quoi)}>Relier<span className="sr"> {nom}</span></Bouton></li>;
  return (
    <Fenetre titre={`Relier l'exigence ${e.id}`} fermer={fermer} large>
      <div className="relier">
        <p>{e.texte}</p>
        <ChampTexte label="Chercher ce qui la réalise ou la vérifie" valeur={texte} invite="Un objet, un écran, une règle, un scénario…" changer={setTexte} />
        {elements.length > 0 && <section aria-label="Éléments du modèle"><h3>Ce qui la réalise</h3><ul className="lignes lignes-gestes">{elements.map((x) => ligne(x.ref, x.label ?? x.nom!, `${SORTES_LIABLES[x.sorte]} · ${module(x.module)}`, { element: x.ref }))}</ul></section>}
        {libres.length > 0 && <section aria-label="Scénarios"><h3>Ce qui la vérifie</h3><ul className="lignes lignes-gestes">{libres.map((s) => ligne(s.id, s.label, `Scénario${s.holdout ? ' tenu à l\'écart' : ''}`, { scenario: s.id }))}</ul></section>}
        <p className="aide" role="status">{error ? (error as Error).message : !demande ? 'Écrivez un nom pour trouver un objet, une liste, une règle, un rôle, un écran, une fonctionnalité ou un paramètre.' : data && !elements.length && !libres.length ? `Rien à relier pour « ${demande} ».` : ''}</p>
        <div className="gestes"><Bouton variante="principal" onPress={fermer}>Terminé</Bouton></div>
      </div>
    </Fenetre>
  );
}
