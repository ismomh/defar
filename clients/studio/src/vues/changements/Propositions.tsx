// « Propositions » : ce que l'assistant et les agents ont préparé, au même endroit. Ce qui attend une décision d'abord.
import { libelleOrigine, majuscule } from '../../../../../src/studio/interface.js';
import { useWeb } from '../../api/etat';
import { usePropositions } from '../../api/requetes';
import { Alerte, Bouton, date, LienBouton, Marque, pluriel, Silhouette, Tableau, Vide, type Colonne } from '../../atelier/base';
import { Page } from '../../gabarits';
import { confierALAssistant } from '../../metier/assistant';

const Statut = ({ x }: { x: any }) => <Marque ton={x.statut === 'en attente' ? 'accent' : x.statut === 'acceptée' ? 'ajoute' : x.statut === 'périmée' ? 'modifie' : 'neutre'}>{x.statut === 'refusée' ? 'Écartée' : majuscule(x.statut)}</Marque>;
const signalements = (x: any) => [
  x.aTrancher && `${x.aTrancher} à regarder de près`, x.horsPerimetre && `${x.horsPerimetre} hors de la demande`, x.hypotheses && pluriel(x.hypotheses, 'hypothèse'), x.suppressions && pluriel(x.suppressions, 'suppression'),
  x.introduites && pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites'), x.revue && x.statut === 'en attente' && 'en relecture', x.aRevoir && 'à revoir',
].filter(Boolean).join(', ');
const colonnes: Colonne<any>[] = [
  { cle: 'demande', titre: 'Demande', large: true, cellule: (x) => <a href={`#/propositions/${x.id}`}>{x.demande ?? `Proposition ${x.id}`}</a> },
  { cle: 'origine', titre: 'Origine', cellule: (x) => <>{libelleOrigine(x.source, x.acteur)}<small className="sous-ligne">{x.id}, {date(x.date)}</small></> },
  { cle: 'statut', titre: 'Statut', cellule: (x) => <Statut x={x} /> },
  { cle: 'lignes', titre: 'Contenu', cellule: (x) => <>{pluriel(x.lignes, 'ligne')}{signalements(x) && <small className="sous-ligne">{signalements(x)}</small>}</> },
];

export default function Propositions() {
  const { data, error } = usePropositions();
  const w = useWeb();
  const assistant = !w || w.assistant;
  if (!data) return <Page titre="Propositions">{error ? <Alerte ton="erreur" titre="Les propositions ne se lisent pas"><p>{(error as Error).message}</p></Alerte> : <Silhouette annonce="Lecture des propositions…" />}</Page>;
  const attente = data.filter((x) => ['en attente', 'périmée'].includes(x.statut));
  const decidees = data.filter((x) => !attente.includes(x));
  return (
    <Page large titre="Propositions" phrase="Les changements préparés par l'assistant ou par votre agent. Vous relisez, vous gardez ce qui convient.">
      {!data.length ? (
        <Vide titre="Aucune proposition" action={assistant ? <Bouton variante="principal" icone="assistant" onPress={() => confierALAssistant({ mode: 'proposer' })}>Écrire à l'assistant</Bouton> : w && <LienBouton href="/agents">Connecter un agent</LienBouton>}>
          <p>{assistant ? 'Demandez par exemple « Quand on rejette une réservation, on doit choisir un motif ».' : 'Un agent connecté peut préparer ici des changements à relire.'} Un changement que vous faites vous-même sur une fiche va directement dans le brouillon.</p>
        </Vide>
      ) : (
        <>
          <section><h2>À décider</h2>{attente.length ? <Tableau legende="Propositions à décider" colonnes={colonnes} lignes={attente} cle={(x) => x.id} /> : <p className="aide">Rien n'attend votre décision.</p>}</section>
          {decidees.length > 0 && <section><h2>Décidées</h2><Tableau legende="Propositions décidées" colonnes={colonnes} lignes={decidees} cle={(x) => x.id} /></section>}
        </>
      )}
    </Page>
  );
}
