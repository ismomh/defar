// Une exigence : son texte, ce qui la réalise, ce qui la vérifie ; ses gestes dans un seul menu.
import { useEffect, useRef, useState } from 'react';
import { LigneAjouter, Marque, MenuActions, pluriel } from '../../atelier/base';
import { confirmer, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { aller } from '../../cadre/route';
import { demandes, sansElement, VERDICTS, type Exigence, type Hypothese, type ScenarioCite } from '../../metier/besoin';
import { adresseNouveau } from '../../metier/scenarios';
import { BESOIN, Traces, useConfier } from './commun';
import { ChoisirFonctionnalite, Relier, useFonctionnalites } from './Relier';

export interface Rang { position: number; total: number }

interface Montree { e: Exigence; scenarios: ScenarioCite[]; hypotheses?: Hypothese[]; /** Sa place dans le besoin, quand la liste suit cet ordre. */ rang?: Rang }

/** Ce qu'on peut faire d'une exigence, et les fenêtres que cela ouvre : les mêmes gestes partout où elle se montre. */
export function useGestesExigence({ e, scenarios, hypotheses = [], rang }: Montree) {
  const fermee = useLecture();
  const { saisir } = useSaisie(BESOIN);
  const [fenetre, setFenetre] = useState<'relier' | 'scenario' | null>(null);
  const { citees, toutes } = useFonctionnalites(e);
  const confier = useConfier();
  const deplacer = (position: number) => void saisir({ op: 'deplacerExigence', identifiant: e.id, position });
  const ecrire = () => { const f = citees.length === 1 ? citees[0] : toutes.length === 1 ? toutes[0] : null; if (f) aller(adresseNouveau(f.module, f.nom, null, e.id)); else setFenetre('scenario'); };
  const precisent = hypotheses.filter((h) => h.exigences.includes(e.id));
  const supprimer = () => void confirmer({
    titre: `Supprimer l'exigence ${e.id} ?`, element: BESOIN, op: { op: 'supprimerExigence', identifiant: e.id }, sansUtilise: true, sansResumes: true,
    note: <><p>{e.texte}</p>{(e.elements.length > 0 || e.scenarios.length > 0) && <p>Ce qui la réalise et ses scénarios restent dans le projet : seul le lien avec le besoin disparaît.</p>}{precisent.length > 0 && <p>{precisent.map((h) => h.id).join(', ')} {precisent.length > 1 ? 'ne la citeront plus' : 'ne la citera plus'}.</p>}</>,
  });
  const cible = { sorte: 'exigence', nom: e.id };
  const actions = fermee ? [] : [
    { libelle: 'Relier…', icone: 'schema' as const, faire: () => setFenetre('relier') },
    toutes.length > 0 && { libelle: 'Écrire un scénario…', icone: 'scenarios' as const, faire: ecrire },
    ...(sansElement(e) ? confier('Réaliser', demandes.realiser(e), cible) : e.scenarios.length ? [] : confier('Vérifier', demandes.verifier(e), cible)),
    rang && { libelle: 'Monter', icone: 'deplacer' as const, empeche: rang.position === 0 ? 'Elle est déjà la première' : null, faire: () => deplacer(rang.position - 1) },
    rang && { libelle: 'Descendre', icone: 'deplacer' as const, empeche: rang.position === rang.total - 1 ? 'Elle est déjà la dernière' : null, faire: () => deplacer(rang.position + 1) },
    { libelle: 'Supprimer…', icone: 'corbeille' as const, danger: true, faire: supprimer },
  ];
  const fenetres = <>{fenetre === 'relier' && <Relier e={e} scenarios={scenarios} fermer={() => setFenetre(null)} />}{fenetre === 'scenario' && <ChoisirFonctionnalite e={e} fermer={() => setFenetre(null)} />}</>;
  return { fermee, actions, precisent, fenetres, relier: () => setFenetre('relier'), ecrire: toutes.length > 0 ? ecrire : null };
}

const opDe = (e: Exigence) => (changements: Record<string, unknown>) => ({ op: 'modifierExigence', identifiant: e.id, changements });
export const TexteExigence = ({ e }: { e: Exigence }) => <Propriete seul type="zone" label={`Texte de ${e.id}`} valeur={e.texte} requis op={(text) => opDe(e)({ text })} />;
export const EtatExigence = ({ e }: { e: Exigence }) => (
  <span className="exigence-etat">
    <Marque ton={VERDICTS[e.verdict].ton}>{VERDICTS[e.verdict].libelle}</Marque>
    {e.verdict !== 'non couverte' && sansElement(e) && <Marque ton="modifie">Rien ne la réalise</Marque>}
  </span>
);
/** Ce qui la réalise, ce qui la vérifie, ce qu'elle suppose, sa note. */
export const DetailExigence = ({ e, precisent }: { e: Exigence; precisent: Hypothese[] }) => (
  <dl>
    <Traces e={e} />
    {precisent.length > 0 && <div><dt>Suppose que</dt><dd><ul>{precisent.map((h) => <li key={h.id}><a href={`#/besoin?hypothese=${h.id}`}>{h.id}</a> {h.texte} <small className={h.rejetee ? 'est-rouge' : h.confirmee ? 'est-vert' : undefined}>{h.statut}</small></li>)}</ul></dd></div>}
    <div><dt>Note</dt><dd><Propriete seul label={`Note de ${e.id}`} valeur={e.note} invite="Ajouter une note" op={(note) => opDe(e)({ note })} /></dd></div>
  </dl>
);

export function LigneExigence({ ouvrir = false, visee = false, ...montree }: Montree & { ouvrir?: boolean; /** Désignée par l'adresse : montrée et ouverte. */ visee?: boolean }) {
  const { e } = montree;
  const [ouverte, setOuverte] = useState(ouvrir || visee || e.verdict === 'non couverte' || e.verdict === 'en échec');
  const { fermee, actions, precisent, fenetres, relier } = useGestesExigence(montree);
  const ligne = useRef<HTMLLIElement>(null);
  useEffect(() => { if (visee) { setOuverte(true); ligne.current?.scrollIntoView({ block: 'center' }); ligne.current?.focus({ preventScroll: true }); } }, [visee]);
  return (
    <li ref={ligne} className={`exigence${visee ? ' est-visee' : ''}`} tabIndex={-1} aria-label={`Exigence ${e.id}`} data-exigence={e.id}>
      <div className="exigence-tete">
        <span className="exigence-id">{e.id}</span>
        <TexteExigence e={e} />
        <EtatExigence e={e} />
        {actions.length > 0 && <MenuActions compact sujet={`Exigence ${e.id}`} actions={actions} />}
      </div>
      <details className="traces" open={ouverte} onToggle={(ev) => setOuverte(ev.currentTarget.open)}>
        <summary>{e.elements.length ? `Réalisée par ${pluriel(e.elements.length, 'élément')}` : 'Rien ne la réalise encore'}, {e.scenarios.length ? `vérifiée par ${pluriel(e.scenarios.length, 'scénario')}` : 'aucun scénario ne la vérifie'}{precisent.length > 0 && `, ${pluriel(precisent.length, 'hypothèse')}`}{e.note && ' · note'}</summary>
        {ouverte && <><DetailExigence e={e} precisent={precisent} />{!fermee && <LigneAjouter faire={relier}>Relier<span className="sr"> l'exigence {e.id}</span>…</LigneAjouter>}</>}
      </details>
      {fenetres}
    </li>
  );
}
