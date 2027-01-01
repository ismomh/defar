// « Changements » (docs/conception-decider-des-changements.md) : ce qui attend une décision, ce que le brouillon contient, et ce
// qui est publié, sur une seule page. Le détail du brouillon et des versions garde ses pages.
import { useEffect, useState } from 'react';
import { libelleOrigine } from '../../../../../src/studio/interface.js';
import { message, useWeb } from '../../api/etat';
import { appeler } from '../../api/client';
import { clientRequetes, CLES, usePropositions } from '../../api/requetes';
import { ecrireEnFile } from '../../api/saisies';
import { Alerte, Bouton, date, LienBouton, Marque, pluriel, Replie, Silhouette, Tableau, Vide, type Colonne } from '../../atelier/base';
import { confirmer } from '../../atelier/saisie';
import { essayer } from '../../cadre/essai';
import { Page } from '../../gabarits';
import { confierALAssistant } from '../../metier/assistant';
import { compteDesNatures, enClair, estSimple, statutDe } from '../../metier/revue';
import { useMagasin } from '../../magasin';
import { BoutonPublier } from './BoutonPublier';
import { derniereAjoutee, useBrouillon, useFermee } from './commun';
import { annulerProposition, appliquerTout, EtiquetteOffice } from './office';

const Statut = ({ x }: { x: any }) => { const s = statutDe(x); return <Marque ton={s.ton}>{s.texte}</Marque>; };
const signalements = (x: any) => [
  x.horsPerimetre && `${x.horsPerimetre} hors de la demande`, x.hypotheses && pluriel(x.hypotheses, 'hypothèse'), 
  x.introduites && pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites'), x.revue && x.statut === 'en attente' && 'en relecture', x.aRevoir && 'à revoir',
].filter(Boolean).join(', ');
const colonnes: Colonne<any>[] = [
  { cle: 'demande', titre: 'Demande', large: true, cellule: (x) => <a href={`#/propositions/${x.id}`}>{x.demande ?? `Proposition ${x.id}`}</a> },
  { cle: 'origine', titre: 'Origine', cellule: (x) => <>{libelleOrigine(x.source, x.acteur)}<small className="sous-ligne">{x.id}, {date(x.date)}</small></> },
  { cle: 'statut', titre: 'Statut', cellule: (x) => <><Statut x={x} />{x.decision?.office && <small className="sous-ligne"><EtiquetteOffice /></small>}</> },
  { cle: 'lignes', titre: 'Contenu', cellule: (x) => <>{pluriel(x.lignes, 'ligne')}{signalements(x) && <small className="sous-ligne">{signalements(x)}</small>}</> },
];

/** Un fichier changé ne périme pas toujours une proposition : la lire la rejoue, et elle redevient à décider si ses lignes valent encore. */
function useVerification(data: any[] | undefined) {
  const ids = (data ?? []).filter((x) => x.aVerifier).map((x) => x.id).join(',');
  useEffect(() => {
    if (!ids) return;
    let actif = true;
    void (async () => {
      for (const id of ids.split(',')) { if (!actif) return; await appeler('GET', `/api/propositions/${id}`).catch(() => null); }
      if (actif) await clientRequetes.invalidateQueries({ queryKey: CLES.propositions });
    })();
    return () => { actif = false; };
  }, [ids]);
}

/** Écarter sans ouvrir : rien n'est écrit, et la proposition reste lisible. */
const ecarter = (x: any) => void confirmer({
  titre: 'Écarter cette proposition ?', verbe: 'Écarter la proposition', danger: true, note: `« ${nomDe(x)} » : rien n'est écrit dans le projet. Elle reste lisible parmi les propositions décidées, et ne peut plus être acceptée.`,
  faire: async () => { await ecrireEnFile(`/api/propositions/${x.id}/refuser`, {}); },
});
const nomDe = (x: any): string => x.demande ?? `Proposition ${x.id}`;

function UneProposition({ x, fermee, occupe, ajouter }: { x: any; fermee: boolean; occupe: boolean; ajouter: () => void }) {
  const perimee = x.statut === 'périmée';
  const simple = estSimple(x);
  const adresse = `#/propositions/${x.id}`;
  const dit = signalements(x);
  return (
    <article className="proposition" aria-label={nomDe(x)}>
      <h3><a href={adresse}>{nomDe(x)}</a></h3>
      {(x.resume || x.premiers?.length > 0) && <p>{x.resume ?? `${x.premiers.map((t: string) => enClair(t).replace(/\.$/, '')).join(' ; ')}${x.lignes > x.premiers.length ? ' ; et la suite' : ''}.`}</p>}
      <p className="etiquettes">{compteDesNatures(x.natures).map((m) => <Marque key={m.texte} ton={m.ton}>{m.texte}</Marque>)}{(perimee || x.aVerifier) && <Statut x={x} />}{x.revision && <Marque ton="accent">Version {x.revision}</Marque>}{x.retouches && <Marque ton="accent">Retouche demandée</Marque>}</p>
      <p className="aide">{libelleOrigine(x.source, x.acteur)}, {date(x.date)}. {x.aTrancher ? <strong>{pluriel(x.aTrancher, 'question')} pour vous.</strong> : simple ? 'Rien de sensible.' : null} {dit && `Aussi : ${dit}.`}</p>
      {perimee && !x.aVerifier && <p className="aide">{x.peremption}. Ouvrez-la pour la recalculer.</p>}
      {x.retenue && <p className="aide">À relire : {x.retenue.join(' ; ')}</p>}
      <div className="gestes">
        {!fermee && simple ? <><Bouton variante="principal" isPending={occupe} onPress={ajouter}>Ajouter au brouillon<span className="sr"> : {nomDe(x)}</span></Bouton><LienBouton href={adresse}>Voir<span className="sr"> : {nomDe(x)}</span></LienBouton></>
          : <LienBouton href={adresse} variante={fermee || perimee ? 'simple' : 'principal'}>{fermee ? 'Voir' : perimee ? 'Ouvrir' : x.aTrancher ? 'Répondre et décider' : 'Relire et décider'}<span className="sr"> : {nomDe(x)}</span></LienBouton>}
        {!fermee && <Bouton variante="nu" onPress={() => ecarter(x)}>Écarter<span className="sr"> : {nomDe(x)}</span></Bouton>}
      </div>
    </article>
  );
}

const etapesActives = (b: any): any[] => (b?.ouvert ? b.etapes.filter((e: any) => e.statut !== 'annulée' && !e.defaite && !e.annule) : []);

/** Où sont les changements : à décider, dans le brouillon, publiés. L'étape où quelque chose attend est marquée. */
function Trajet({ aDecider, brouillon, publies }: { aDecider: number; brouillon: number; publies: number }) {
  const pas: [string, number, string][] = [['À décider', aDecider, 'Préparé pour vous. Rien n\'est encore changé.'], ['Dans le brouillon', brouillon, 'Vous l\'essayez. Le projet ne change pas encore.'], ['Publié', publies, 'La référence du projet, version après version.']];
  const ici = aDecider ? 0 : brouillon ? 1 : publies ? 2 : 0;
  return <ol className="trajet" aria-label="Où sont vos changements">{pas.map(([titre, n, texte], i) => <li key={titre} aria-current={i === ici ? 'step' : undefined}><span className="trajet-compte">{n}</span><strong>{titre}</strong><p className="aide">{texte}</p></li>)}</ol>;
}

function EncartBrouillon({ b, fermee }: { b: any; fermee: boolean }) {
  const etapes = etapesActives(b);
  return (
    <aside className="encart-brouillon" aria-label="Brouillon">
      <div className="ligne-regle"><h2>Brouillon</h2>{b?.ouvert && (b.validation.erreurs ? <Marque ton="retire">{pluriel(b.validation.erreurs, 'erreur')}</Marque> : <Marque ton="ajoute">Sans erreur</Marque>)}</div>
      {!b?.ouvert ? <p className="aide">Vide. Ce que vous acceptez, et ce que vous changez vous-même sur une fiche, se rassemble ici avant d'être publié.</p> : (
        <>
          {etapes.length ? <ul className="lignes">{[...etapes].reverse().map((e: any) => {
            const titre = e.saisies ? 'Vos saisies' : e.demande ?? (e.proposition ? `Proposition ${e.proposition}` : 'Modifications à la main');
            return <li key={e.numero} className="ligne-regle"><div>{e.proposition ? <a href={`#/propositions/${e.proposition}`}>{titre}</a> : titre}<small className="sous-ligne">{date(e.date)}{e.source && !e.saisies ? `, ${libelleOrigine(e.source)}` : ''}</small>{e.office && <EtiquetteOffice />}</div>
              {e.proposition && !fermee && <Bouton petit variante="nu" onPress={() => annulerProposition({ id: e.proposition, demande: e.demande })}>Annuler<span className="sr"> : {titre}</span></Bouton>}</li>;
          })}</ul> : <p className="aide">Ouvert, encore vide.</p>}
          <div className="gestes"><BoutonPublier erreurs={b.validation.erreurs} /><Bouton icone="jouer" onPress={() => void essayer()}>Essayer</Bouton></div>
          <p className="aide"><a href="#/brouillon">Tout le détail du brouillon</a></p>
        </>
      )}
    </aside>
  );
}

/** Juste après une décision : l'essayer, revenir dessus, ou passer à la suite. */
function Ajoutee({ suivante, annulable }: { suivante?: any; annulable: boolean }) {
  const a = useMagasin(derniereAjoutee);
  useEffect(() => () => derniereAjoutee.poser(null), []);
  if (!a) return null;
  return (
    <Alerte ton={a.valide ? 'succes' : 'attention'} titre={`« ${a.demande} » est dans le ${a.brouillon ? 'brouillon' : 'projet'}`} fermer={() => derniereAjoutee.poser(null)}
      actions={<><Bouton icone="jouer" onPress={() => void essayer()}>Essayer</Bouton>{a.brouillon && annulable && <Bouton icone="annuler" onPress={() => annulerProposition(a)}>Annuler</Bouton>}{suivante && <LienBouton variante="principal" href={`#/propositions/${suivante.id}`}>Proposition suivante</LienBouton>}</>}>
      <p>{a.valide ? a.brouillon ? 'Le projet ne change qu\'à la publication : essayez ce changement, ou annulez-le.' : 'C\'est écrit dans le projet.' : <>Le modèle a des erreurs : <a href="#/anomalies?gravite=erreur">voir ce qui est à corriger</a>.</>}</p>
    </Alerte>
  );
}

export default function Propositions() {
  const { data, error } = usePropositions();
  const { data: b } = useBrouillon();
  const w = useWeb();
  useVerification(data);
  const fermee = Boolean(useFermee());
  const [occupe, setOccupe] = useState<string | null>(null);
  const assistant = !w || w.assistant;
  if (!data) return <Page titre="Changements">{error ? <Alerte ton="erreur" titre="Les propositions ne se lisent pas"><p>{(error as Error).message}</p></Alerte> : <Silhouette annonce="Lecture des changements…" />}</Page>;
  const attente = data.filter((x) => ['en attente', 'périmée'].includes(x.statut));
  const simples = attente.filter(estSimple);
  const decidees = data.filter((x) => !attente.includes(x));
  const appliquer = async (quoi: any[], cle: string) => {
    setOccupe(cle);
    try {
      const faites = await appliquerTout(quoi.map((x) => x.id), quoi.length === 1);
      if (quoi.length === 1 && faites) derniereAjoutee.poser({ id: quoi[0].id, demande: nomDe(quoi[0]), brouillon: true, valide: true });
    } catch (e) { message.poser({ ton: 'erreur', titre: 'Rien n\'est ajouté au brouillon', texte: (e as Error).message }); } finally { setOccupe(null); }
  };
  return (
    <Page large titre="Changements" phrase="Une demande devient une proposition. Vous décidez, vous essayez, vous publiez.">
      <Trajet aDecider={attente.length} brouillon={etapesActives(b).length} publies={(b?.historique ?? []).filter((h: any) => h.statut === 'publié').length} />
      <Ajoutee suivante={attente[0]} annulable={!fermee} />
      <div className="changements-page">
        <section aria-label="À décider"><div className="ligne-regle"><h2>À décider</h2>{!fermee && simples.length > 1 && <Bouton isPending={occupe === 'simples'} onPress={() => void appliquer(simples, 'simples')}>Ajouter les {simples.length} simples au brouillon</Bouton>}</div>
          {attente.length ? attente.map((x) => <UneProposition key={x.id} x={x} fermee={fermee} occupe={occupe === x.id} ajouter={() => void appliquer([x], x.id)} />)
            : data.length ? <Vide titre="Tout est décidé"><p>Les prochaines propositions arriveront ici.</p></Vide> : (
              <Vide titre="Demandez un changement avec vos mots" action={assistant ? <Bouton variante="principal" icone="assistant" onPress={() => confierALAssistant({ mode: 'proposer' })}>Écrire à l'assistant</Bouton> : w && <LienBouton href="/agents">{w.agent === 'connecte' ? 'Voir mes agents' : 'Connecter un agent'}</LienBouton>}>
                <p>Par exemple : « Quand on rejette une réservation, on doit choisir un motif ». La proposition arrive ici, et rien ne change avant votre décision.</p></Vide>)}</section>
        <EncartBrouillon b={b} fermee={fermee} />
      </div>
      {decidees.length > 0 && <Replie titre="Propositions décidées" niveau={2} resume={String(decidees.length)}><Tableau legende="Propositions décidées" colonnes={colonnes} lignes={decidees} cle={(x) => x.id} /></Replie>}
    </Page>
  );
}
