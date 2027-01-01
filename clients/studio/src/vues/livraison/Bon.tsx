// Bon de livraison : à gauche, ce qui attend une lecture (réserves, ou échecs) ; à droite, ce que la fabrication prouve et
// ce qu'elle ne couvre pas ; en bas, où en est la signature et le bouton suivant. Les textes viennent du serveur
// (src/studio/bon.js, reserves.js).
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { adresseApi, appeler, telecharger } from '../../api/client';
import { message } from '../../api/etat';
import { clientRequetes, CLES, rangerReponse, useProjet } from '../../api/requetes';
import { direEchec } from '../../api/saisies';
import { Alerte, Bouton, date, Marque, pluriel, Replie, Silhouette, Tableau, Vide } from '../../atelier/base';
import { Case, ChampTexte, ChoixPhrases } from '../../atelier/champs';
import { Fenetre } from '../../atelier/saisie';
import { Decision, Page } from '../../gabarits';
import { nomRetenu, retenirNom } from '../../metier/analyste';
import { phraseVerdict, TONS, verdict } from '../../metier/livraison';
import { useFermee } from '../changements/commun';
import { Echecs, Frise } from './Frise';

const CLE = ['bon'] as const;
const useBon = () => useQuery({ queryKey: CLE, queryFn: () => appeler<{ enCours: any; erreur: any; bon: any }>('GET', '/api/bon'), refetchOnMount: 'always' });
const relire = () => Promise.all([clientRequetes.invalidateQueries({ queryKey: CLE }), clientRequetes.invalidateQueries({ queryKey: CLES.projet })]);
/** Un geste refusé se dit, et la page se relit : le bon a pu être remplacé ou périmer entre-temps. */
const refuse = (titre: string) => (e: unknown) => { direEchec(titre)(e); void relire(); };

const Puces = ({ l }: { l: string[] }) => <ul className="puces">{l.map((x) => <li key={x}>{x}</li>)}</ul>;
const TITRE = 'Bon de livraison';
const EN_COURS = 'Vous pouvez continuer à travailler : le bon décrira le modèle tel qu\'il était au lancement.';

function Reserve({ r, fige, lisible, bon }: { r: any; fige: boolean; lisible: boolean; bon: string }) {
  const [attente, setAttente] = useState<boolean | null>(null);
  const marquer = async (lue: boolean) => {
    setAttente(lue);
    try { await rangerReponse(CLE, await appeler('POST', '/api/bon/reserves', { bon, reserve: r.id, lue })); void clientRequetes.invalidateQueries({ queryKey: CLES.projet }); } catch (e) { refuse('La lecture n\'est pas notée')(e); } finally { setAttente(null); }
  };
  return (
    <article className={`changement${r.lue ? ' est-ecarter' : ''}`} aria-label={r.titre}>
      <div className="ligne-regle"><h4>{r.titre}</h4>{lisible && <Case label="Lue" valeur={attente ?? r.lue} lecture={fige} changer={(v) => void marquer(v)} />}</div>
      {r.explication && <p>{r.explication}</p>}
      {r.consequence && <p className="aide">{r.consequence}</p>}
      {r.liens.length > 0 && <p className="liens">{r.liens.map((l: any) => <a key={l.adresse} href={l.adresse}>{l.libelle}</a>)}</p>}
      <details className="technique"><summary>Détail technique</summary><p>{r.texte}</p></details>
    </article>
  );
}

/** Au-delà, les réserves se rangent par groupes repliables, le premier à lire ouvert. */
const SANS_GROUPES = 8;
function Reserves({ b, fige }: { b: any; fige: boolean }) {
  // Ouvert à l'arrivée ; lire la dernière réserve d'un groupe ne le referme pas sous le doigt.
  const [ouvert] = useState(() => b.groupes.find((g: any) => g.reserves.some((r: any) => !r.lue))?.cle ?? b.groupes[0]?.cle);
  const cartes = (l: any[]) => l.map((r) => <Reserve key={r.id} r={r} bon={b.id} fige={fige} lisible={b.conforme} />);
  return (
    <section className="changements-groupe">
      <h2>{b.conforme ? 'Réserves à lire avant de signer' : 'Réserves'}</h2>
      {b.conforme && <p className="aide">Une réserve est un point que la fabrication n'a pas pu vérifier, ou que quelqu'un doit accepter en connaissance de cause. En la marquant lue, vous dites l'avoir comprise, pas qu'elle est résolue.</p>}
      {b.total <= SANS_GROUPES ? cartes(b.groupes.flatMap((g: any) => g.reserves)) : b.groupes.map((g: any) => (
        <Replie key={g.cle} titre={g.titre} niveau={3} ouvert={g.cle === ouvert} resume={b.conforme ? `${pluriel(g.reserves.filter((r: any) => r.lue).length, 'lue')} sur ${g.reserves.length}` : String(g.reserves.length)}><div className="pile">{cartes(g.reserves)}</div></Replie>
      ))}
    </section>
  );
}

/** Ce que prouve la fabrication, et ce que ce bon ne couvre pas. */
function Preuves({ b }: { b: any }) {
  const total = b.familles.reduce((s: number, f: any) => s + f.total, 0);
  const nombre = (n: number) => n.toLocaleString('fr-FR');
  return (
    <div className="pile">
      <h2>Ce qui a été vérifié</h2>
      <Tableau legende="Vérifications" lignes={b.verifications as any[]} cle={(v) => v.court} colonnes={[
        { cle: 'titre', titre: 'Vérification', large: true, cellule: (v) => <>{v.titre}<small className="sous-ligne">{v.preuve}</small></> },
        { cle: 'bilan', titre: 'Résultat', cellule: (v) => <Marque ton={TONS[v.etat] ?? 'neutre'}>{v.bilan}</Marque> }]} />
      {total > 0 && <Replie titre="Contrôles tirés du modèle" resume={nombre(total)}><dl className="deux-colonnes">{b.familles.map((f: any) => <div key={f.label}><dt>{f.label}</dt><dd>{f.reussis === f.total ? nombre(f.total) : `${nombre(f.reussis)} sur ${nombre(f.total)}`}</dd></div>)}</dl>
        {b.comparaisons > 0 ? <p className="aide">Dont {nombre(b.comparaisons)} qui comparent l'application fabriquée à l'aperçu. Le bon fait sur l'aperçu n'a rien à comparer : il en compte donc moins.</p> : b.reference && <p className="aide">L'application fabriquée en passera davantage : elle est aussi comparée à cet aperçu.</p>}</Replie>}
      {b.structures && <Replie titre="Qui voit quelles structures" resume={pluriel(b.structures.lignes.length, 'rôle')}><dl className="deux-colonnes">{b.structures.lignes.map((l: any) => <div key={l.role}><dt>{l.role}</dt><dd>{l.texte}</dd></div>)}</dl>
        {b.structures.controles > 0 && <p className="aide">Contrôlé sur le jeu d'essai : {pluriel(b.structures.reussis, 'contrôle réussi', 'contrôles réussis')} sur {b.structures.controles}. <a href="#/modele/structures">Voir en tant qu'une personne</a></p>}</Replie>}
      {[['Règles à développer', b.parties.filter((p: any) => !p.catalogue)], ['Règles venues du catalogue', b.parties.filter((p: any) => p.catalogue)]].map(([titre, l]: any) => l.length > 0 && <Replie key={titre} titre={titre} resume={String(l.length)}><ul className="lignes">{l.map((p: any) => <li key={p.label}><strong>{p.label}</strong> <Marque ton={TONS[p.etat] ?? 'neutre'}>{p.texte}</Marque><small className="sous-ligne">{p.detail}</small></li>)}</ul></Replie>)}
      <Replie titre="Ce que ce bon ne couvre pas" resume={pluriel(b.limites.length + b.autresLimites.length + b.limitesCloisonnement.length, 'limite')}>
        <Puces l={b.limites} />
        {b.autresLimites.length > 0 && <><h4>Propres à ce que ce projet utilise</h4><Puces l={b.autresLimites} /></>}
        {b.limitesCloisonnement.length > 0 && <><h4>Du cloisonnement par structure</h4><Puces l={b.limitesCloisonnement} /></>}
      </Replie>
      <section className="sous-partie"><h3>Signatures</h3>
        <ul className="lignes">{b.signatures.map((s: any) => <li key={s.role}><strong>{s.titre}</strong> {s.signe ? <Marque ton="ajoute">Signé</Marque> : <Marque>À signer</Marque>}<small className="sous-ligne">{s.signe ? `Par ${s.signe.nom}, le ${date(s.signe.date)}` : s.motif ?? s.phrase}</small></li>)}</ul></section>
    </div>
  );
}

function Signer({ b, fermer }: { b: any; fermer: () => void }) {
  const libres = b.signatures.filter((s: any) => !s.signe);
  const [role, setRole] = useState<string>(libres.find((s: any) => !s.motif)?.role ?? '');
  const [nom, setNom] = useState(nomRetenu);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const signer = async () => {
    if (!nom.trim()) { setRefus('Écrivez le nom du signataire.'); return; }
    setOccupe(true);
    try {
      await rangerReponse(CLE, await appeler('POST', '/api/bon/signer', { bon: b.id, role, nom: nom.trim() }));
      if (role === 'analyste') retenirNom(nom.trim());
      void clientRequetes.invalidateQueries({ queryKey: CLES.projet });
      fermer();
      message.poser({ ton: 'succes', titre: 'Bon signé', texte: `Par ${nom.trim()}. Il reste gardé, même remplacé par un autre.` });
    } catch (e) { setRefus((e as Error).message); setOccupe(false); void relire(); }
  };
  return (
    <Fenetre titre="Signer le bon" fermer={fermer}>
      <ChoixPhrases label="Vous signez en tant que" valeur={role} changer={setRole} options={libres.map((s: any) => ({ valeur: s.role, phrase: s.titre, aide: s.phrase, empeche: s.motif }))} />
      <ChampTexte label="Nom du signataire" nom="signataire" requis valeur={nom} changer={(v) => { setNom(v); setRefus(null); }} erreur={refus} aide="La signature garde ce nom, la date et l'empreinte du modèle. Elle ne remplace pas une signature électronique." />
      <div className="gestes est-fin"><Bouton onPress={fermer}>Annuler</Bouton><Bouton variante="principal" isPending={occupe} onPress={() => void signer()}>Signer</Bouton></div>
    </Fenetre>
  );
}

const exporter = () => telecharger(adresseApi('/api/bon/page'), 'bon-de-livraison.html').then((f) => message.poser({ ton: 'succes', titre: 'La page du bon est prête', texte: `${f}. Elle s'imprime depuis votre navigateur. Les scénarios tenus à l'écart n'y figurent pas.` }), refuse('La page n\'a pas été exportée'));
async function detaille() {
  try {
    const r = await appeler<{ markdown: string; fichier: string }>('GET', '/api/bon/detail');
    const lien = document.createElement('a');
    lien.href = URL.createObjectURL(new Blob([r.markdown], { type: 'application/octet-stream' }));
    lien.download = r.fichier;
    lien.click();
    window.setTimeout(() => URL.revokeObjectURL(lien.href), 60_000);
  } catch (e) { refuse('Le bon détaillé n\'est pas rendu')(e); }
}

export default function Bon() {
  const { data, error } = useBon();
  const { data: projet } = useProjet();
  const fermee = useFermee();
  const [occupe, setOccupe] = useState(false);
  const [signe, setSigne] = useState(false);
  if (!data) return <Page titre={TITRE}>{error ? <Alerte ton="erreur" titre="Le bon ne se lit pas"><p>{(error as Error).message}</p></Alerte> : <Silhouette annonce="Lecture du bon…" />}</Page>;
  const { enCours, erreur, bon: b } = data;
  const fabriquer = () => { setOccupe(true); void appeler('POST', '/api/bon/fabriquer', {}).then(() => { message.poser(null); return relire(); }, refuse('La fabrication n\'a pas été lancée')).finally(() => setOccupe(false)); };
  const interrompue = erreur && <Alerte ton="erreur" titre="La fabrication s'est interrompue"><p>{erreur.message}. Aucun nouveau bon n'a été rendu.</p></Alerte>;
  if (enCours) return <Page titre="Bon en préparation" phrase={`Lancé le ${date(enCours.lance)}${enCours.brouillon ? ' sur le brouillon ouvert' : ''}.`}><p role="status">{EN_COURS}</p><Frise rangs={enCours.verifications} /></Page>;
  if (!b) {
    return (
      <Page titre={TITRE} phrase="Ce qui est prouvé de l'application, et ce qui reste à accepter avant de la mettre en service.">
        {interrompue}
        <Vide titre="Aucun bon pour ce projet" action={<Bouton variante="principal" empeche={fermee} isPending={occupe} onPress={fabriquer}>Vérifier l'application</Bouton>}>
          <p>La vérification rejoue les scénarios, puis contrôle les droits, les structures et les règles, personne par personne. Par exemple : « un demandeur ne voit que ses propres demandes ».</p><p>Elle dure de quelques secondes à une minute et ne change rien au projet.</p>
        </Vide>
      </Page>
    );
  }
  const [mot, ton] = verdict(b);
  const signees = b.signatures.filter((s: any) => s.signe).length;
  const fige = Boolean(fermee) || Boolean(b.perime) || !b.conforme || signees > 0;
  const signable = b.signatures.find((s: any) => !s.signe && !s.motif);
  const refus = fermee ?? (signable ? null : b.signatures.find((s: any) => !s.signe)?.motif ?? 'Le bon est signé.');
  const aRefaire = !b.conforme || Boolean(b.perime);
  return (
    <>
      <Decision titre={b.version ? `Bon de la version ${b.version}` : TITRE} etat={<Marque ton={ton}>{mot}</Marque>}
        phrase={<><p>{phraseVerdict(b)}</p><p className="aide">Fabriqué le {date(b.date)} · {b.reference ? 'Aperçu, sans application de production' : `Cible ${b.cible}`}{b.brouillon ? ' · Fait sur un brouillon' : ''}</p></>}
        actions={[{ libelle: 'Exporter la page', icone: 'image', faire: () => void exporter() }, { libelle: 'Télécharger le bon détaillé', icone: 'documents', faire: () => void detaille() }]}
        changements={<>
          {interrompue}
          {b.perime && <Alerte ton="attention" titre="Ce bon ne décrit plus le modèle"><p>{pluriel(b.perime.total, 'changement')} depuis sa fabrication :</p><Puces l={b.perime.textes} />{b.perime.total > b.perime.textes.length && <p>et {pluriel(b.perime.total - b.perime.textes.length, 'autre')}.</p>}<p>On ne peut plus le signer. Vérifiez à nouveau pour en obtenir un à jour.</p></Alerte>}
          {b.echecs && <section className="changements-groupe"><h2>Ce qui a échoué</h2><p className="aide">Vérification « {b.echecs.verification} ».{b.echecs.rang < 3 ? ' La fabrication s\'est arrêtée là : les vérifications suivantes n\'ont pas été faites.' : ''}</p><Echecs echecs={b.echecs} /></section>}
          {b.total > 0 ? <Reserves key={b.id} b={b} fige={fige} /> : !b.echecs && <p className="aide">Aucune réserve : rien à accepter avant de signer.</p>}
        </>}
        titreEffet="Ce que dit le bon" effet={<Preuves b={b} />}
        compte={signees === b.signatures.length ? 'Le bon est signé.' : signees ? `${pluriel(signees, 'signature')} sur ${b.signatures.length}` : aRefaire ? 'Ce bon ne se signe pas.' : b.total ? `${pluriel(b.lues, 'réserve lue', 'réserves lues')} sur ${b.total}` : 'Prêt à signer'}
        decision={<><Bouton variante={aRefaire ? 'principal' : 'simple'} empeche={fermee} isPending={occupe} onPress={fabriquer}>Vérifier à nouveau</Bouton>{!aRefaire && signees < b.signatures.length && <Bouton variante="principal" empeche={refus} onPress={() => setSigne(true)}>Signer…</Bouton>}{signees > 0 && projet && <a className="bouton est-simple" href="#/livrees"><span>Mise en service</span></a>}</>} />
      {signe && <Signer b={b} fermer={() => setSigne(false)} />}
    </>
  );
}
