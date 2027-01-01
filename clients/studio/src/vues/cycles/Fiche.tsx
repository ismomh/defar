// Fiche d'un cycle de vie, dans l'ordre fixé (docs/refonte-studio-defar.md, section 4.2) : ses transitions et ses états,
// ses approbations, qui y a droit, ce qui s'en sert, ses réglages.
import { avecVue } from '../../../../../src/studio/adresses.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { LienBouton, Ligne, LigneAjouter, Marque, Replie, Tableau } from '../../atelier/base';
import { Propriete, useLecture } from '../../atelier/saisie';
import { adresseDePage, ouvrirPanneau, useRoute } from '../../cadre/route';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { LienElement, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { cleTransition } from '../../metier/scenarios';
import { useNonVerifiees } from '../scenarios/commun';
import { base, circuitsDe, elementCycle, elementDuCycle, liste, modifiablesDe, optionsEtats, quiDe, quiFaitQuoi, trajetDe, transitionLue, transitionsDe } from '../../metier/cycles';
import { fenetre } from './commun';
import { Etapes } from './Panneaux';
import { DessinDuCircuit, useActionsDuCycle } from './SchemaCycle';

const etroit = () => matchMedia('(max-width: 720px)').matches;

function Transitions({ f, actif }: { f: TypeFiche; actif: string | null }) {
  const fermee = useLecture();
  const ts = transitionsDe(f);
  const jamais = useNonVerifiees();
  const ajouter = () => fenetre.poser({ sorte: 'transition', cycle: elementCycle(f) });
  const avant = (t: any) => { const l = transitionLue(f, t.id); return [...(l?.garde ? [l.garde] : []), ...(l?.exigences?.length ? [`${l.exigences.join(', ')} à remplir`] : [])]; };
  return (
    <Partie id="transitions" titre="Transitions" compte={ts.length} estVide={!ts.length} vide="Aucune : les fiches restent dans leur état de départ." ajouter={{ libelle: 'Ajouter une transition', faire: ajouter }}>
      {ts.length > 0 && (
        <Tableau legende={`Transitions de ${f.label}`} origine="transition" lignes={ts} cle={(t) => t.id} actif={actif} ouvrir={(t) => ouvrirPanneau(elementDuCycle(f, 'transition', t.id))} pied={!fermee && <LigneAjouter faire={ajouter}>Ajouter une transition…</LigneAjouter>}
          colonnes={[
            { cle: 'nom', titre: 'Bouton', cellule: (t) => t.label ?? t.id },
            { cle: 'trajet', titre: 'De → vers', cellule: (t) => trajetDe(f, t) },
            { cle: 'qui', titre: 'Qui peut le faire', cellule: (t) => quiDe(f, t) },
            { cle: 'verifiee', titre: 'Vérifiée', large: true, cellule: (t) => (t.system || !jamais ? '' : jamais.has(cleTransition(elementDuCycle(f, 'transition', t.id))) ? <Marque ton="modifie">Non vérifiée</Marque> : 'Oui') },
            { cle: 'avant', titre: 'Avant', large: true, cellule: (t) => avant(t).map((x, i) => <span key={i} className="sous-ligne">{x}</span>) },
          ]} />
      )}
    </Partie>
  );
}

function Etats({ f, actif }: { f: TypeFiche; actif: string | null }) {
  const fermee = useLecture();
  const def = f.definition ?? {};
  const etats: any[] = f.etats ?? [];
  const ajouter = () => fenetre.poser({ sorte: 'etat', cycle: elementCycle(f) });
  return (
    <Partie id="etats" titre="États" compte={etats.length} ajouter={{ libelle: 'Ajouter un état', faire: ajouter }}>
      <Tableau legende={`États de ${f.label}`} origine="etat" lignes={etats} cle={(e) => e.code} actif={actif} ouvrir={(e) => ouvrirPanneau(elementDuCycle(f, 'etat', e.code))} pied={!fermee && <LigneAjouter faire={ajouter}>Ajouter un état…</LigneAjouter>}
        colonnes={[
          { cle: 'nom', titre: 'État', cellule: (e) => e.label },
          { cle: 'place', titre: 'Place', cellule: (e) => (e.code === def.initial ? 'Départ' : liste(def.final).includes(e.code) ? 'Fin' : '') },
          { cle: 'modifiable', titre: 'Fiche modifiable', large: true, cellule: (e) => (modifiablesDe(f).includes(e.code) ? 'Oui' : '') },
        ]} />
    </Partie>
  );
}

function Circuits({ f, panneau }: { f: TypeFiche; panneau: Element | null }) {
  const circuits = circuitsDe(f);
  const fermee = useLecture();
  const creer = () => fenetre.poser({ sorte: 'circuit', cycle: elementCycle(f) });
  return (
    <Partie id="circuits" titre="Circuits d'approbation" compte={circuits.length} estVide={!circuits.length} vide="Aucun : chaque transition se fait d'un seul geste." ajouter={{ libelle: 'Créer un circuit d\'approbation', faire: creer }}>
      {circuits.map(([nom, c]) => (
        <section key={nom} className="sous-partie" aria-label={`Circuit ${c.label ?? nom}`}>
          <h4><LienElement element={elementDuCycle(f, 'circuit', nom)}>{c.label ?? nom}</LienElement> <small>{c.mode === 'parallel' ? 'Les étapes se font en même temps' : 'Les étapes se suivent'}</small>{!transitionsDe(f).some((t) => t.approval === nom) && <> <Marque ton="hypothese">Pas encore demandé</Marque></>}</h4>
          {etroit() ? <Etapes f={f} circuit={nom} /> : <><DessinDuCircuit f={f} circuit={nom} panneau={panneau} />{!fermee && <LigneAjouter faire={() => fenetre.poser({ sorte: 'etape', cycle: elementCycle(f), circuit: nom })}>Ajouter une étape…</LigneAjouter>}</>}
        </section>
      ))}
    </Partie>
  );
}

export function FicheCycle({ element }: { element: Element }) {
  const requete = useFiche(element);
  const r = useRoute();
  const { data: index } = useIndex();
  const module = useLibelleModule();
  const actions = useActionsDuCycle();
  return (
    <SelonFiche requete={requete} retour="#/modele/cycles">{(f) => {
      const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierCycle', ...base(f), changements: faire(v) });
      const m = index?.modules.find((x) => x.nom === f.module);
      const fonctionnalite = m?.fonctionnalites?.find((x) => x.nom === f.fonctionnalite)?.label ?? f.fonctionnalite;
      const [moduleObjet, nomObjet] = String(f.entite ?? '').includes(':') ? f.entite.split(':') : [f.module, f.entite];
      const objet = index?.modules.find((x) => x.nom === moduleObjet)?.entites?.find((x) => x.nom === nomObjet)?.label ?? nomObjet;
      const p = r.panneau;
      const droits = quiFaitQuoi(f);
      const approbations = transitionsDe(f).filter((t) => t.approval);
      return (
        <Fiche element={element} nom={f.label!} sorte={`Cycle de vie · ${module(f.module)}`} liste={{ href: '#/modele/cycles', libelle: 'Cycles de vie' }}
          titre={<Propriete seul type="titre" label="Nom du cycle" valeur={f.label} requis op={op((label) => ({ label }))} />}
          phrase={<><Propriete seul type="zone" label="Description" valeur={f.definition?.description} invite="Dire à quoi sert ce cycle" op={op((description) => ({ description }))} /><p className="aide">Suit l'objet <LienElement element={{ sorte: 'entite', module: moduleObjet, nom: nomObjet }}>{objet}</LienElement>, dans la fonctionnalité <a href={`#/modele/regles/${f.module}/${f.fonctionnalite}`}>{fonctionnalite}</a>.</p></>}
          principale={<LienBouton href={avecVue(adresseDePage(r), 'schema')!} icone="schema">Voir le schéma</LienBouton>} actions={actions(f)}>
          <Transitions f={f} actif={p?.sorte === 'transition' ? p.nom! : null} />
          <Etats f={f} actif={p?.sorte === 'etat' ? p.nom! : null} />
          <Circuits f={f} panneau={p} />
          <Partie id="droits" titre="Qui y a droit" compte={droits.length + approbations.length} estVide={!droits.length && !approbations.length} vide="Personne encore : aucune transition.">
            <ul className="lignes">
              {droits.map((d) => <li key={d.cle}>{d.role ? <LienElement element={{ sorte: 'role', module: f.module, nom: d.role }}>{d.label}</LienElement> : d.label}<small> {d.gestes.map((g) => g.label).join(', ')}</small></li>)}
              {approbations.map((t) => <li key={t.id}>{quiDe(f, t)}<small> {t.label ?? t.id}</small></li>)}
            </ul>
          </Partie>
          <Partie id="utilise" titre="Utilisé par" compte={f.utilisePar?.length ?? 0} estVide={!f.utilisePar?.length} vide="Rien d'autre dans le modèle ne s'en sert encore."><UtilisePar lignes={f.utilisePar ?? []} module={f.module} sujet={{ sorte: 'Cycle de vie', titre: f.label! }} /></Partie>
          <Partie id="reglages" titre="Réglages">
            <Replie titre="Départ et noms" niveau={4} resume={`Départ : ${(f.etats ?? []).find((e: any) => e.code === f.definition?.initial)?.label ?? '—'}`}>
              <div>
                <Propriete label="État de départ" type="choix" valeur={f.definition?.initial} options={optionsEtats(f)} op={op((initial) => ({ initial }))} />
                <Ligne label="Nom technique"><p><code>{f.fonctionnalite}/{f.nom}</code></p></Ligne>
              </div>
            </Replie>
          </Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}
