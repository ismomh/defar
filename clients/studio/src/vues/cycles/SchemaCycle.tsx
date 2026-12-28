// Schéma d'un cycle de vie (docs/refonte-studio-defar.md, sections 5.2 à 5.5) : ses états, ses transitions. Tirer un lien
// crée une transition, double-cliquer pose un état ; tout se fait aussi par la fiche.
import { useEffect, useMemo, type ReactNode } from 'react';
import { useFiche } from '../../api/requetes';
import type { Element, Fiche } from '../../api/types';
import { Bouton, MenuActions } from '../../atelier/base';
import { ChampChoix, type Option } from '../../atelier/champs';
import { useLecture } from '../../atelier/saisie';
import { aller, ouvrirPanneau } from '../../cadre/route';
import { PageSchema, SelonFiche } from '../../gabarits';
import { useActionsAide } from '../../metier/Liens';
import { ACCORD, DEMANDE, dessinDuCircuit, dessinDuCycle, elementCycle, elementDuCycle, REFUS } from '../../metier/cycles';
import { cleTransition, NON_VERIFIEE } from '../../metier/scenarios';
import { Schema } from '../../schema';
import { useNonVerifiees } from '../scenarios/commun';
import { fenetre, fermerFenetre } from './commun';
import { supprimerCycle, useGestesDuCycle } from './Gestes';

/** Actions d'un cycle, les mêmes au-dessus du schéma et sur la fiche. */
export function useActionsDuCycle() {
  const assistant = useActionsAide();
  const fermee = useLecture();
  return (f: Fiche) => [
    ...(fermee ? [] : [
      { libelle: 'Ajouter une transition', icone: 'cycles' as const, faire: () => fenetre.poser({ sorte: 'transition', cycle: elementCycle(f) }) },
      { libelle: 'Créer un circuit d\'approbation', icone: 'coche' as const, faire: () => fenetre.poser({ sorte: 'circuit', cycle: elementCycle(f) }) },
      { libelle: 'Garder ce cycle comme modèle…', icone: 'copier' as const, faire: () => fenetre.poser({ sorte: 'garder', cycle: elementCycle(f) }) },
      { libelle: 'Nouveau cycle de vie…', icone: 'cycles' as const, faire: () => fenetre.poser({ sorte: 'cycle', module: f.module! }) },
    ]),
    ...assistant(elementCycle(f), f.label!),
    ...(fermee ? [] : [{ libelle: 'Supprimer ce cycle…', icone: 'corbeille' as const, danger: true, faire: () => supprimerCycle(f) }]),
  ];
}

export function DessinDuCycle({ f, panneau }: { f: Fiche; panneau: Element | null }) {
  const fermee = useLecture();
  const cycle = elementCycle(f);
  const jamais = useNonVerifiees();
  const { noeuds, liens } = useMemo(() => { const d = dessinDuCycle(f); return { noeuds: d.noeuds, liens: d.liens.map((l) => (jamais?.has(cleTransition(elementDuCycle(f, 'transition', l.id.slice(0, l.id.lastIndexOf('|'))))) ? { ...l, note: NON_VERIFIEE, phrase: `${l.phrase}. Aucun scénario ne la franchit` } : l)) }; }, [f, jamais]);
  const { gestes, carte } = useGestesDuCycle(f);
  useEffect(() => fermerFenetre, []);
  const actif = panneau?.sorte === 'etat' ? panneau.nom! : panneau?.sorte === 'transition' ? `transition:${panneau.nom}` : null;
  return (
    <Schema nom={f.label!} cle={`cycle:${f.module}/${f.fonctionnalite}/${f.nom}`} noeuds={noeuds} liens={liens} actif={actif}
      ouvrirNoeud={(code) => ouvrirPanneau(elementDuCycle(f, 'etat', code))}
      ouvrirLien={(id) => ouvrirPanneau(elementDuCycle(f, 'transition', id.slice(0, id.lastIndexOf('|'))))}
      relier={fermee ? undefined : (de, vers) => fenetre.poser({ sorte: 'transition', cycle, de, vers, carte: vers })}
      poser={fermee ? undefined : (depuis) => fenetre.poser({ sorte: 'suivant', cycle, ...(depuis ? { depuis } : {}), carte: true })} gestes={gestes} carte={carte}
      legende={<><span>Double trait : état final</span>{liens.some((l) => l.pointille) && <span>Pointillé : fait par le système</span>}{liens.some((l) => l.note) && <span>Non vérifiée : aucun scénario ne la franchit</span>}</>} />
  );
}

/** Étapes d'un circuit, dessinées dans la fiche de son cycle. */
export function DessinDuCircuit({ f, circuit, panneau }: { f: Fiche; circuit: string; panneau: Element | null }) {
  const { noeuds, liens } = useMemo(() => dessinDuCircuit(f, circuit), [f, circuit]);
  const c = f.definition?.approvals?.[circuit];
  const rangs = c?.mode === 'parallel' ? c.steps.length : 1;
  const ouvrir = (id: string) => {
    if (id === DEMANDE || id === ACCORD) { const t = f.definition.transitions.find((x: any) => x.approval === circuit); ouvrirPanneau(t ? elementDuCycle(f, 'transition', t.id) : elementDuCycle(f, 'circuit', circuit)); } else if (id === REFUS) ouvrirPanneau(elementDuCycle(f, 'transition', c.onReject));
    else ouvrirPanneau(elementDuCycle(f, 'etape', id, circuit));
  };
  return (
    <Schema nom={`Circuit ${c?.label ?? circuit}`} cle={`circuit:${f.module}/${f.fonctionnalite}/${f.nom}/${circuit}`} noeuds={noeuds} liens={liens} hauteur={Math.min(420, 190 + rangs * 90)}
      actif={panneau?.sorte === 'etape' && panneau.circuit === circuit ? panneau.nom! : null} ouvrirNoeud={ouvrir}
      legende={c?.onReject && <span>Pointillé : en cas de refus</span>} />
  );
}

export function SchemaDuCycle({ element, panneau, choix, cycles }: { element: Element; panneau: Element | null; choix: ReactNode; cycles: Option[] }) {
  const requete = useFiche(element);
  const actions = useActionsDuCycle();
  const fermee = useLecture();
  const f = requete.data;
  const outils = (
    <>
      {cycles.length > 1 && <ChampChoix label="Cycle de vie" labelCache valeur={`#/modele/cycles/${element.module}/${element.fonctionnalite}/${element.nom}`} options={cycles} changer={(a) => aller(a)} />}
      {choix}
      {f && !fermee && <Bouton variante="principal" icone="plus" onPress={() => fenetre.poser({ sorte: 'etat', cycle: element })}>Ajouter un état</Bouton>}
      {f && <MenuActions sujet={f.label!} actions={actions(f)} />}
    </>
  );
  return (
    <PageSchema titre={f?.label ?? 'Cycle de vie'} outils={outils}>
      <SelonFiche requete={requete} retour="#/modele/cycles">{(x) => <DessinDuCycle f={x} panneau={panneau} />}</SelonFiche>
    </PageSchema>
  );
}
