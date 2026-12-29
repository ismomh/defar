// « Brouillon » : ce qu'on a changé et pas encore publié, étape par étape. On y revient en arrière, on l'essaie, on le
// relit, puis on le publie ou on l'abandonne ; le projet n'est pas touché entre-temps.
import { useState, type ReactNode } from 'react';
import { confirmationRetour, libelleOrigine, majuscule } from '../../../../../src/studio/interface.js';
import { ErreurApi } from '../../api/client';
import { message, useWeb } from '../../api/etat';
import { clientRequetes, useConversation } from '../../api/requetes';
import { defaire, direEchec, ecrireEnFile } from '../../api/saisies';
import { Alerte, Bouton, date, LienBouton, Marque, pluriel, Replie, Silhouette, Tableau, Vide } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { confirmer, Fenetre } from '../../atelier/saisie';
import { essayer } from '../../cadre/Cadre';
import { enClair } from '../../metier/revue';
import { Page } from '../../gabarits';
import { BoutonPublier } from './BoutonPublier';
import { useBrouillon, useFermee } from './commun';
import { annulerProposition, EtiquetteOffice } from './office';

const ouvrir = async () => { const f = await ecrireEnFile('/api/brouillon/ouvrir', { nom: 'Brouillon ouvert depuis le studio' }); message.poser({ ton: 'info', titre: `Brouillon ${f.id} ouvert`, texte: 'Vos changements porteront sur lui jusqu\'à sa publication ou son abandon.' }); };

/** Retour à une étape : dit d'abord ce qu'il retire ; refusé si une étape s'est ajoutée ailleurs depuis. */
function revenir(b: any, cible: number) {
  const c = confirmationRetour({ etapes: b.etapes, courante: b.etape ?? 0, cible });
  void confirmer({
    titre: `Revenir à l'étape ${cible} ?`, note: c.texte, danger: c.retirees > 0, verbe: c.retirees ? `Revenir et retirer ${pluriel(c.retirees, 'étape')}` : `Revenir à l'étape ${cible}`,
    faire: async () => {
      try {
        const r = await ecrireEnFile('/api/brouillon/revenir', { etape: cible, brouillon: b.ouvert.id, derniere: Math.max(0, ...b.etapes.map((e: any) => e.numero)), journal: b.ouvert.journal ?? 0 });
        const propositions = r.annulees.filter((a: any) => a.proposition).map((a: any) => `${a.proposition} (${a.statut})`).join(', ');
        message.poser({ ton: r.validation.erreurs ? 'attention' : 'succes', titre: `Brouillon revenu à l'étape ${r.etape}`, texte: `${pluriel(r.annulees.length, 'étape annulée', 'étapes annulées')}${propositions ? ` ; propositions : ${propositions}` : ''}. ${r.validation.valide ? 'Le brouillon est valide.' : `Le brouillon a ${pluriel(r.validation.erreurs, 'erreur')} : voyez les anomalies.`}` });
      } catch (e) {
        if (!(e instanceof ErreurApi) || e.code !== 'etapes-changees') throw e;
        message.poser({ ton: 'attention', titre: 'Rien n\'est défait', texte: majuscule(e.message) });
        await clientRequetes.invalidateQueries();
      }
    },
  });
}

function Abandon({ fermer }: { fermer: () => void }) {
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const faire = async () => {
    setOccupe(true);
    try { const r = await ecrireEnFile('/api/brouillon/abandonner', { motif }); fermer(); message.poser({ ton: 'info', titre: `Brouillon ${r.id} abandonné`, texte: 'Rien n\'a été écrit dans le projet.' }); } catch (e) { setRefus((e as Error).message); setOccupe(false); }
  };
  return (
    <Fenetre titre="Abandonner ce brouillon ?" fermer={fermer}>
      <p>Ses changements ne seront pas publiés. Le projet n'est pas touché, et le brouillon reste lisible dans l'historique.</p>
      <ChampTexte label="Motif" valeur={motif} changer={setMotif} aide="Facultatif" />
      {refus && <p className="est-faute" role="alert">{refus}</p>}
      <div className="gestes est-fin"><Bouton onPress={fermer}>Annuler</Bouton><Bouton variante="danger" isPending={occupe} onPress={() => void faire()}>Abandonner le brouillon</Bouton></div>
    </Fenetre>
  );
}

/** Saisies directes d'une étape, la plus récente d'abord ; celles de l'étape en cours s'annulent une à une. */
function Saisies({ b, e, annulee, fermee }: { b: any; e: any; annulee: boolean; fermee: boolean }) {
  const lignes = (b.saisies?.lignes ?? []).filter((l: any) => l.etape === e.numero).sort((x: any, y: any) => y.numero - x.numero);
  const enCours = !annulee && b.saisies?.etape === e.numero;
  return (
    <>
      {lignes.length ? <ul className="lignes">{lignes.map((l: any) => { const t = l.resumes?.length ? enClair(l.resumes.join(' ; ')) : `Modification de « ${l.libelle} »`; return <li key={l.numero}>{l.statut === 'annulée' ? <><s>{t}</s> <small>{l.annulee?.par === 'retour' ? 'annulée par un retour en arrière' : 'annulée'}</small></> : t}</li>; })}</ul> : <p className="aide">Aucune saisie.</p>}
      {enCours && !fermee && (b.saisies.annuler || b.saisies.refaire) && <div className="gestes">
        {b.saisies.annuler && <Bouton petit icone="annuler" onPress={() => void defaire('annuler')}>Annuler la dernière saisie</Bouton>}
        {b.saisies.refaire && <><Bouton petit onPress={() => void defaire('refaire')}>Refaire</Bouton><span className="aide">{enClair(b.saisies.refaire.resume ?? '')}</span></>}</div>}
      {!annulee && !enCours && e.close && <p className="aide">Étape close : ses saisies ne s'annulent plus une à une ; revenez plutôt à une étape.</p>}
    </>
  );
}

/** Étapes et retours en arrière, du plus récent au plus ancien. */
function Etapes({ b, fermee }: { b: any; fermee: boolean }) {
  const { data } = useConversation();
  const occupe = data?.conversation?.statut === 'en cours';
  const courante = b.etape ?? 0;
  const Retour = ({ n }: { n: number }) => (n === courante || fermee ? null : <Bouton petit variante="nu" empeche={occupe ? 'L\'assistant travaille : attendez sa fin pour revenir en arrière.' : null} onPress={() => revenir(b, n)}>Revenir à l'étape {n}</Bouton>);
  const actuel = <Marque ton="accent">État actuel</Marque>;
  const lignes: { cle: string; quand: string; contenu: ReactNode }[] = [
    ...b.etapes.map((e: any) => {
      const annulee = e.statut === 'annulée';
      const depuis = e.precedente !== undefined && e.precedente !== e.numero - 1 ? `, depuis l'étape ${e.precedente}` : '';
      const annulable = !annulee && !e.defaite && e.proposition && !fermee;
      const titre = e.annule ? e.demande : e.saisies ? 'Vos saisies' : e.horsOutillage ? (e.reprise ? e.demande : 'Modifications faites hors des étapes') : <a href={`#/propositions/${e.proposition}`}>{e.demande ?? `Proposition ${e.proposition}`}</a>;
      return { cle: `e${e.numero}`, quand: e.date, contenu: (
        <article className={annulee ? 'est-annulee' : undefined} aria-label={`Étape ${e.numero}`}>
          <div className="ligne-regle"><div><h3>{titre} {annulee || e.defaite ? <Marque>Annulée</Marque> : e.numero === courante && actuel} {e.office && !annulee && !e.defaite && <EtiquetteOffice />}</h3><p className="aide">Étape {e.numero}{depuis} · {date(e.date)}{!e.saisies && e.source ? ` · ${libelleOrigine(e.source)}` : ''}{annulee ? ` · annulée le ${date(e.annulee?.date)}, retour à l'étape ${e.annulee?.retour}` : e.defaite ? ` · annulée par l'étape ${e.defaite}` : ''}</p></div>{!annulee && <div className="gestes">{annulable && <Bouton petit variante="nu" empeche={occupe ? 'L\'assistant travaille : attendez sa fin pour annuler.' : null} onPress={() => annulerProposition({ id: e.proposition, demande: e.demande })}>Annuler<span className="sr"> la proposition {e.proposition}</span></Bouton>}<Retour n={e.numero} /></div>}</div>
          {e.office?.hypotheses > 0 && !annulee && !e.defaite && <p className="aide">{pluriel(e.office.hypotheses, 'ligne supposée', 'lignes supposées')} : <a href={`#/propositions/${e.proposition}`}>à vérifier avant de publier</a>.</p>}
          {e.horsOutillage && !e.reprise && <p>Ces changements ne viennent ni d'une proposition ni d'une saisie : relisez-les avant de publier.</p>}
          {e.saisies ? <Saisies b={b} e={e} annulee={annulee} fermee={fermee} /> : e.changements?.length ? <Replie titre="Changements" niveau={4} resume={String(e.changements.length)} ouvert={false}><ul className="lignes">{e.changements.map((c: string, i: number) => <li key={i}>{enClair(c)}</li>)}</ul></Replie> : <p className="aide">Aucun changement du modèle.</p>}
        </article>) };
    }),
    ...(b.ouvert.retours ?? []).map((r: any, i: number) => ({ cle: `r${i}`, quand: r.date, contenu: <><p><strong>Retour à l'étape {r.etape}</strong></p><p className="aide">{date(r.date)} · {r.annulees.length ? `${r.annulees.length > 1 ? 'étapes annulées' : 'étape annulée'} : ${r.annulees.join(', ')}` : 'aucune étape annulée'}</p>{r.horsEtapes?.length > 0 && <Replie titre="Modifications hors des étapes, écartées" niveau={4} resume={String(r.horsEtapes.length)}><ul className="lignes">{r.horsEtapes.map((c: string) => <li key={c}>{enClair(c)}</li>)}</ul></Replie>}</> })),
  ].sort((x, y) => String(y.quand).localeCompare(String(x.quand)));
  return (
    <ol className="fil-etapes">
      {lignes.map((l) => <li key={l.cle}>{l.contenu}</li>)}
      <li><div className="ligne-regle"><div><h3>Ouverture {courante === 0 && actuel}</h3><p className="aide">Étape 0 · {date(b.ouvert.ouvert)} · une copie du projet</p></div><Retour n={0} /></div></li>
    </ol>
  );
}

const Precedents = ({ historique }: { historique: any[] }) => (historique.length > 0 && (
  <Replie titre="Brouillons précédents" niveau={2} resume={String(historique.length)}>
    <Tableau legende="Brouillons précédents" lignes={historique} cle={(h) => h.id} colonnes={[
      { cle: 'nom', titre: 'Brouillon', cellule: (h) => <>{h.nom}<small className="sous-ligne">{h.id}</small></> }, { cle: 'statut', titre: 'Statut', cellule: (h) => <Marque ton={h.statut === 'publié' ? 'ajoute' : 'neutre'}>{majuscule(h.statut)}</Marque> },
      { cle: 'ferme', titre: 'Fermé le', cellule: (h) => date(h.ferme) }, { cle: 'changements', titre: 'Changements', cellule: (h) => <>{h.changements?.length ?? 0}{h.motif && <small className="sous-ligne">Motif : {h.motif}</small>}</> }]} />
  </Replie>
)) || null;

export default function Brouillon() {
  const { data: b, error } = useBrouillon();
  const fermee = useFermee();
  const demande = useWeb()?.demande;
  const [abandon, setAbandon] = useState(false);
  if (!b) return <Page titre="Brouillon">{error ? <Alerte ton="erreur" titre="Le brouillon ne se lit pas"><p>{(error as Error).message}</p></Alerte> : <Silhouette annonce="Lecture du brouillon…" />}</Page>;
  if (!b.ouvert) {
    return (
      <Page titre="Brouillon" phrase="Une copie de travail du projet, pour essayer des changements avant de les publier.">
        <Vide titre="Aucun brouillon ouvert" action={!fermee && <Bouton onPress={() => void ouvrir().catch(direEchec('Le brouillon n\'est pas ouvert'))}>Ouvrir un brouillon vide</Bouton>}><p>Il s'ouvre tout seul à votre première saisie, par exemple un attribut ajouté à un objet, ou quand vous gardez une proposition. Vous l'essayez, puis vous le publiez ou l'abandonnez.</p></Vide>
        <Precedents historique={b.historique} />
      </Page>
    );
  }
  const v = b.validation;
  const h = b.horsEtapes;
  const n = b.changements.length;
  return (
    <Page titre={b.ouvert.nom} phrase={`Brouillon ${b.ouvert.id}, ouvert le ${date(b.ouvert.ouvert)}. Le projet n'est pas touché tant que vous ne publiez pas.`}
      principale={<><LienBouton href="#/brouillon/revue">Relire tout</LienBouton><BoutonPublier erreurs={v.erreurs} /></>}
      actions={[{ libelle: 'Essayer l\'application', icone: 'jouer', faire: () => void essayer() }, { libelle: 'Jouer les scénarios', icone: 'scenarios', href: '#/modele/scenarios' }, !fermee && { libelle: 'Abandonner le brouillon…', icone: 'corbeille', danger: true, faire: () => setAbandon(true) }]}>
      {demande && <Alerte titre={`${demande.par.nom} demande la publication`}><p>« {demande.phrase} »</p></Alerte>}
      {v.erreurs > 0 ? <Alerte ton="erreur" titre={`Le brouillon a ${pluriel(v.erreurs, 'erreur')}`}><p><a href="#/anomalies?gravite=erreur">Voir ce qui est à corriger</a> avant de publier.</p></Alerte> : <p className="aide">Le brouillon est valide{v.avertissements ? `, avec ${pluriel(v.avertissements, 'point')} d'attention` : ''}.</p>}
      {h && <Alerte ton="attention" titre={`${h.changements ? pluriel(h.changements.length, 'changement fait', 'changements faits') : 'Brouillon modifié'} à la main, hors des étapes (${h.etape ? `depuis l'étape ${h.etape}` : 'depuis son ouverture'})`}><p>Ils ne viennent d'aucune proposition : la relecture les signale, et revenir à une étape les écarterait.</p>{h.changements?.length > 0 && <ul className="lignes">{h.changements.map((c: string) => <li key={c}>{enClair(c)}</li>)}</ul>}</Alerte>}
      <section><h2>Ce qui change dans le projet</h2>{n ? <ul className="lignes">{b.changements.map((c: any, i: number) => <li key={i}>{enClair(c.resume)}</li>)}</ul> : <p className="aide">Aucun changement par rapport au projet.</p>}</section>
      <section><h2>Étapes</h2><Etapes b={b} fermee={Boolean(fermee)} /></section>
      <Precedents historique={b.historique} />
      {abandon && <Abandon fermer={() => setAbandon(false)} />}
    </Page>
  );
}
