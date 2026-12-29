// « Composer » une règle nommée : la même page pour une condition, un contrôle, un filtre, un calcul ou un approbateur.
import { useState } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { appeler } from '../../api/client';
import { useFiche } from '../../api/requetes';
import type { Element, Fiche } from '../../api/types';
import { Alerte, LienBouton, Vide } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { Fenetre, Formulaire } from '../../atelier/saisie';
import { SelonFiche } from '../../gabarits';
import { PageComposeur } from '../../metier/composeur/Page';
import { seCompose, USAGES, type Usage } from '../../metier/regles';
import { elementScenario, identifiant } from '../../metier/scenarios';
import { useScenarios } from '../scenarios/commun';

interface EssaiEcrit { etape: any; persona: string; refus: string | null }

export default function Composer({ element }: { element: Element }) {
  const requete = useFiche(element);
  const [scenario, setScenario] = useState<EssaiEcrit | { erreur: string } | null>(null);
  return (
    <SelonFiche requete={requete} retour="#/modele/regles">{(f) => {
      const def = f.definition ?? {};
      const fiche = { href: adresseDe(element)!, libelle: 'La règle' };
      if (!seCompose(f)) return <div className="page"><Vide titre="Cette règle ne se compose pas" action={<LienBouton href={fiche.href}>Revenir à la règle</LienBouton>}><p>Elle ne porte sur aucun objet : il n'y a aucun champ à comparer.</p></Vide></div>;
      const entite = f.cible.module === f.module ? f.cible.entite : `${f.cible.module}:${f.cible.entite}`;
      // Une règle de la bibliothèque devient la première ligne de la sienne ; une règle à développer part de rien.
      const depart = def.expr ?? (typeof def.rule === 'string' ? { rule: def.with ? [def.rule, def.with] : def.rule } : undefined);
      return (
        <>
          <PageComposeur key={def.toImplement ? 'neuve' : 'ecrite'} element={element} module={f.module!} entite={entite} genre={['computation', 'approver'].includes(f.usage) ? 'valeur' : 'condition'} usage={f.usage} regle={f.nom} depart={depart}
            titre={f.label!} sous={`${USAGES[f.usage as Usage] ?? 'Règle'} · ${f.cible.label}`} retour={fiche}
            tete={<>
              {def.toImplement && <Alerte titre="Ce qu'elle doit dire">{def.description}</Alerte>}
              {scenario && 'erreur' in scenario && <Alerte ton="attention" titre="Pas de scénario possible" fermer={() => setScenario(null)}>{scenario.erreur}</Alerte>}
            </>}
            enregistrer={(expr) => ({ op: 'modifierRegle', module: f.module, regle: f.nom, changements: { ...(def.toImplement ? { toImplement: null, ...(def.source !== undefined ? { source: null } : {}) } : {}), ...(def.rule !== undefined ? { rule: null, ...(def.with !== undefined ? { with: null } : {}) } : {}), expr } })}
            scenario={f.usage !== 'validation' ? undefined : async (essai) => {
              try { setScenario(await appeler<EssaiEcrit>('POST', '/api/regles/scenario', { module: f.module, entite, regle: f.nom, ...essai })); } catch (e) { setScenario({ erreur: (e as Error).message }); }
            }} />
          {scenario && 'etape' in scenario && <EnScenario f={f} s={scenario} fermer={() => setScenario(null)} />}
        </>
      );
    }}</SelonFiche>
  );
}

function EnScenario({ f, s, fermer }: { f: Fiche; s: EssaiEcrit; fermer: () => void }) {
  const { data: liste } = useScenarios();
  const id = (titre: string) => identifiant(titre, f.module!, liste?.scenarios);
  return (
    <Fenetre titre="En faire un scénario" fermer={fermer}>
      <Formulaire sujet="Nouveau scénario" element={{ sorte: 'fonctionnalite', module: f.module, nom: f.fonctionnalite }} bouton="Créer le scénario" fermer={fermer} depart={{ titre: `${f.label} : ${s.refus ? 'une saisie refusée' : 'une saisie acceptée'}` }}
        controler={(v) => ({ titre: v.titre.trim() ? null : 'Ce champ est obligatoire.' })}
        op={(v) => ({ op: 'ajouterScenario', module: f.module, fonctionnalite: f.fonctionnalite, scenario: { id: id(v.titre), label: v.titre.trim(), steps: [s.etape] } })}
        ouvrir={(v) => elementScenario({ module: f.module, fonctionnalite: f.fonctionnalite, nom: id(v.titre) })}>
        {({ v, poser, erreurs }) => <>
          <p>{s.persona} crée cet enregistrement : {s.refus ? <>la saisie est refusée, « {s.refus} ».</> : 'la saisie est acceptée.'} Le scénario le vérifiera à chaque changement.</p>
          <ChampTexte label="Ce que montre le scénario" requis valeur={v.titre} erreur={erreurs.titre} changer={(titre) => poser({ titre })} />
        </>}
      </Formulaire>
    </Fenetre>
  );
}
