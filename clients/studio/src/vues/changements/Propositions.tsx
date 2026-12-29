// « Propositions » : ce que l'assistant et les agents ont préparé, au même endroit. Ce qui attend une décision d'abord.
import { useState } from 'react';
import { libelleOrigine, majuscule } from '../../../../../src/studio/interface.js';
import { message, useWeb } from '../../api/etat';
import { usePropositions } from '../../api/requetes';
import { Alerte, Bouton, date, LienBouton, Marque, pluriel, Silhouette, Tableau, Vide, type Colonne } from '../../atelier/base';
import { Page } from '../../gabarits';
import { confierALAssistant } from '../../metier/assistant';
import { useFermee } from './commun';
import { appliquerTout, EtiquetteOffice } from './office';

const Statut = ({ x }: { x: any }) => <Marque ton={x.statut === 'en attente' ? 'accent' : x.statut === 'acceptée' ? 'ajoute' : x.statut === 'périmée' ? 'modifie' : 'neutre'}>{x.statut === 'refusée' ? 'Écartée' : majuscule(x.statut)}</Marque>;
const signalements = (x: any) => [
  x.aTrancher && `${x.aTrancher} à regarder de près`, x.horsPerimetre && `${x.horsPerimetre} hors de la demande`, x.hypotheses && pluriel(x.hypotheses, 'hypothèse'), x.suppressions && pluriel(x.suppressions, 'suppression'),
  x.introduites && pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites'), x.revue && x.statut === 'en attente' && 'en relecture', x.aRevoir && 'à revoir',
].filter(Boolean).join(', ');
const colonnes: Colonne<any>[] = [
  { cle: 'demande', titre: 'Demande', large: true, cellule: (x) => <a href={`#/propositions/${x.id}`}>{x.demande ?? `Proposition ${x.id}`}</a> },
  { cle: 'origine', titre: 'Origine', cellule: (x) => <>{libelleOrigine(x.source, x.acteur)}<small className="sous-ligne">{x.id}, {date(x.date)}</small></> },
  { cle: 'statut', titre: 'Statut', cellule: (x) => <><Statut x={x} />{x.decision?.office && <small className="sous-ligne"><EtiquetteOffice /></small>}</> },
  { cle: 'lignes', titre: 'Contenu', cellule: (x) => <>{pluriel(x.lignes, 'ligne')}{signalements(x) && <small className="sous-ligne">{signalements(x)}</small>}{x.retenue && <small className="sous-ligne">À relire : {x.retenue.join(' ; ')}</small>}</> },
];

export default function Propositions() {
  const { data, error } = usePropositions();
  const w = useWeb();
  const fermee = useFermee();
  const [occupe, setOccupe] = useState(false);
  const assistant = !w || w.assistant;
  if (!data) return <Page titre="Propositions">{error ? <Alerte ton="erreur" titre="Les propositions ne se lisent pas"><p>{(error as Error).message}</p></Alerte> : <Silhouette annonce="Lecture des propositions…" />}</Page>;
  const attente = data.filter((x) => ['en attente', 'périmée'].includes(x.statut));
  const pretes = attente.filter((x) => x.statut === 'en attente' && !x.retenue);
  const appliquer = async () => { setOccupe(true); try { await appliquerTout(pretes.map((x) => x.id)); } catch (e) { message.poser({ ton: 'erreur', titre: 'Les propositions ne sont pas appliquées', texte: (e as Error).message }); } finally { setOccupe(false); } };
  const decidees = data.filter((x) => !attente.includes(x));
  return (
    <Page large titre="Propositions" phrase="Les changements préparés par l'assistant ou par votre agent. Vous relisez, vous gardez ce qui convient.">
      {!data.length ? (
        <Vide titre="Aucune proposition" action={assistant ? <Bouton variante="principal" icone="assistant" onPress={() => confierALAssistant({ mode: 'proposer' })}>Écrire à l'assistant</Bouton> : w && <LienBouton href="/agents">Connecter un agent</LienBouton>}>
          <p>{assistant ? 'Demandez par exemple « Quand on rejette une réservation, on doit choisir un motif ».' : 'Un agent connecté peut préparer ici des changements à relire.'} Un changement que vous faites vous-même sur une fiche va directement dans le brouillon.</p>
        </Vide>
      ) : (
        <>
          <section><div className="ligne-regle"><h2>À décider</h2>{!fermee && pretes.length > 0 && <Bouton isPending={occupe} onPress={() => void appliquer()}>{pretes.length > 1 ? 'Tout appliquer au brouillon' : 'Appliquer au brouillon'}</Bouton>}</div>
            {!fermee && pretes.length > 0 && <p className="aide">Sans relire une à une : ce qui touche un droit, une règle ou un circuit, supprime, ou fait échouer un scénario reste ici.</p>}
            {attente.length ? <Tableau legende="Propositions à décider" colonnes={colonnes} lignes={attente} cle={(x) => x.id} /> : <p className="aide">Rien n'attend votre décision.</p>}</section>
          {decidees.length > 0 && <section><h2>Décidées</h2><Tableau legende="Propositions décidées" colonnes={colonnes} lignes={decidees} cle={(x) => x.id} /></section>}
        </>
      )}
    </Page>
  );
}
