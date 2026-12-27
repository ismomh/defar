// Mise en service : à gauche, où en est la version, étape par étape ; à droite, ce que deviennent les données, et les
// questions auxquelles répondre ; en bas, ce qui bloque et le bouton suivant. Dans un Studio Web qui a une fabrique, la
// version publiée se fabrique et se télécharge ; sinon elle se prépare, et l'exploitant la fabrique.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { appeler, appelerStudio, PROJET_WEB } from '../../api/client';
import { adresseProjetWeb, message, useWeb } from '../../api/etat';
import { clientRequetes, CLES, rangerReponse, useProjet } from '../../api/requetes';
import { direEchec } from '../../api/saisies';
import type { ProjetWeb } from '../../api/types';
import { Alerte, Bouton, date, LienBouton, Marque, Replie, Silhouette, Vide, pluriel } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { confirmer } from '../../atelier/saisie';
import { useRoute } from '../../cadre/route';
import { Decision, Page } from '../../gabarits';
import { empechement, numeroPropose, quelleVersion, taille, titreDEchec } from '../../metier/livraison';
import { useFermee } from '../changements/commun';
import { cleMiseAJour, decisionsAPrendre, EffetDonnees, resumeDeLEffet, useMiseAJour } from '../changements/EffetDonnees';
import { Echecs, Frise } from './Frise';

const TITRE = 'Mise en service';
const RYTHME = 2000;
const CLE_FABRIQUE = ['web', 'fabrication'] as const;
/** Une version préparée, finie ou mise en service change aussi l'effet sur les données et le projet. */
const relireLeReste = () => Promise.all([cleMiseAJour('projet'), CLES.projet, ['bon']].map((queryKey) => clientRequetes.invalidateQueries({ queryKey })));

type Rang = { titre: string; faite: boolean; corps: ReactNode };
const Etapes = ({ rangs }: { rangs: Rang[] }) => {
  const suivante = rangs.findIndex((r) => !r.faite);
  return <ol className="marche">{rangs.map((r, i) => <li key={r.titre} aria-current={i === suivante ? 'step' : undefined} className={r.faite ? 'est-reussi' : i === suivante ? 'est-en-cours' : undefined}><span className="etape-rang" aria-hidden="true">{r.faite ? '✓' : i + 1}</span><div className="pile"><h2>{r.titre}{r.faite && <span className="sr"> (fait)</span>}</h2>{r.corps}</div></li>)}</ol>;
};
const Aide = ({ children }: { children: ReactNode }) => <p className="aide">{children}</p>;

/** Numéro saisi, ou celui que la page propose tant que rien n'est écrit. */
const Numero = ({ valeur, changer }: { valeur: string; changer: (v: string) => void }) => <ChampTexte label="Numéro de la version" nom="numero" valeur={valeur} changer={changer} aide="Trois nombres, par exemple 1.2.0" />;

const Questions = ({ m }: { m: any }) => (m.questions.length
  ? <ul className="lignes">{m.questions.map((q: any) => <li key={q.id}>{q.texte} <Marque ton={!q.decision ? 'modifie' : q.decision.perte ? 'retire' : 'ajoute'}>{!q.decision ? 'À décider' : q.decision.perte ? 'Perte' : 'Décidé'}</Marque>{q.decision && <small className="sous-ligne">{q.decision.texte}</small>}</li>)}</ul>
  : <Aide>Rien à décider.</Aide>);

/** Essai sur une copie des données : fait chez l'exploitant, son compte rendu est déposé ici. */
function Essai({ m, ouverte }: { m: any; ouverte: boolean }) {
  const r = m.repetition;
  const champ = useRef<HTMLInputElement>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const deposer = async () => {
    const fichier = champ.current?.files?.[0];
    if (!fichier) { setRefus('Choisissez d\'abord le compte rendu rendu par l\'exploitant.'); return; }
    setOccupe(true);
    let rapport = null;
    try { rapport = JSON.parse(await fichier.text()); } catch { /* le serveur refuse ce qui n'est pas un compte rendu */ }
    try {
      const apres = await rangerReponse(cleMiseAJour('projet'), await appeler('POST', '/api/mise-a-jour/repetition', { rapport }));
      setRefus(null);
      if (champ.current) champ.current.value = '';
      message.poser(apres.repetition.etat === 'ecart' ? { ton: 'attention', titre: 'Compte rendu déposé, avec un écart', texte: 'La version ne doit pas être mise en service en l\'état.' } : { ton: 'succes', titre: 'Compte rendu déposé', texte: 'La mise à jour a été répétée sans écart sur une copie des données.' });
    } catch (e) { setRefus((e as Error).message); } finally { setOccupe(false); }
  };
  return (
    <>
      {!r ? <Aide>L'exploitant essaie la mise à jour sur une copie des données, puis vous rend un compte rendu.{ouverte ? '' : ' La version vient d\'abord.'}</Aide> : (
        <>
          <p><Marque ton={r.etat === 'conforme' ? 'ajoute' : r.etat === 'ecart' ? 'retire' : 'modifie'}>{r.etat === 'conforme' ? 'Tout est conforme' : r.etat === 'perimee' ? 'À refaire' : `${pluriel(r.ecarts.length, 'écart')} à comprendre`}</Marque> <small>Essai du {date(r.le)}</small></p>
          {r.etat === 'ecart' && <p>{r.ecarts.join('. ')}. La version ne doit pas être mise en service en l'état.</p>}
          {r.etat === 'perimee' && <p>Le modèle ou une décision a changé depuis l'essai du {date(r.le)}. Ses nombres restent affichés, avec leur date.</p>}
          <dl className="deux-colonnes">{r.lignes.map((l: any) => <div key={l.libelle}><dt>{l.libelle}</dt><dd>{l.valeur}</dd></div>)}</dl>
        </>
      )}
      {ouverte && <div className="depot"><div className="champ"><label className="champ-label" htmlFor="compte-rendu">Compte rendu de l'exploitant</label><input ref={champ} id="compte-rendu" type="file" accept="application/json,.json" className="champ-controle" aria-invalid={refus ? true : undefined} aria-describedby={refus ? 'compte-rendu-refus' : undefined} onChange={() => setRefus(null)} />{refus && <p id="compte-rendu-refus" className="champ-erreur" role="alert">{refus}</p>}</div>
        <Bouton isPending={occupe} onPress={() => void deposer()}>{r ? 'Déposer le nouveau compte rendu' : 'Déposer le compte rendu'}</Bouton></div>}
    </>
  );
}

const Brouillon = ({ m }: { m: any }) => m.brouillon && <Alerte titre="Un brouillon est ouvert"><p>Ses changements n'entreront dans la version qu'une fois publiés. <a href="#/brouillon">Voir le brouillon</a></p></Alerte>;
const ceQuiChange = (m: any): Rang => (m.enService
  ? { titre: `Ce qui change depuis la version ${m.enService.version}`, faite: true, corps: <p>{resumeDeLEffet(m)}.</p> }
  : { titre: 'Première version', faite: true, corps: <Aide>Elle part d'une base vide : il n'y a pas de données à reprendre.</Aide> });
const enServiceDepuis = (m: any) => (m.enService ? `En service : version ${m.enService.version}, depuis le ${date(m.enService.depuis)}.` : 'Aucune version n\'est encore en service.');

// ---- Sans fabrique : la version se prépare ici ---------------------------------------------------------------------

function Preparation({ m, fermee, effet }: { m: any; fermee: string | null; effet: ReactNode }) {
  const { enService, preparee } = m;
  const [saisi, setSaisi] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const numero = preparee?.version ?? saisi ?? numeroPropose(m);
  const faite = Boolean(preparee?.aJour);
  const rien = enService && !preparee && !m.questions.length && !m.automatiques.length && !m.sansEffet.length;
  const raison = fermee ?? (m.brouillon ? 'Publiez ou abandonnez d\'abord le brouillon.' : m.enAttente ? `Il reste ${decisionsAPrendre(m.enAttente)}.` : rien ? 'Le projet n\'a pas changé depuis la version en service.' : null);
  const agir = (geste: 'preparer' | 'rouvrir') => {
    setOccupe(true);
    void (async () => {
      await rangerReponse(cleMiseAJour('projet'), await appeler('POST', `/api/mise-a-jour/${geste}`, geste === 'preparer' ? { version: numero.trim() } : {}));
      setSaisi(null);
      void clientRequetes.invalidateQueries({ queryKey: CLES.projet });
      message.poser(geste === 'preparer' ? { ton: 'succes', titre: `Version ${numero} préparée`, texte: 'Elle est prête à être essayée sur une copie des données, puis mise en service par l\'exploitant.' } : { ton: 'info', titre: 'Préparation rouverte', texte: 'Vos décisions sont gardées.' });
    })().catch(direEchec(geste === 'preparer' ? 'La version n\'est pas préparée' : 'La préparation n\'est pas rouverte')).finally(() => setOccupe(false));
  };
  const essaye = m.repetition?.etat === 'conforme';
  const rangs: Rang[] = [
    ceQuiChange(m),
    ...(enService ? [{ titre: 'Questions sur les données', faite: !m.enAttente, corps: <Questions m={m} /> }] : []),
    { titre: 'Préparer la version', faite, corps: <><Aide>Préparer fige le contenu de la version. Rien n'est mis en service{enService ? ` : les utilisateurs continuent en ${enService.version}` : ''}.</Aide>
      {preparee ? <div className="ligne-regle"><p>{faite ? `Préparée le ${date(preparee.le)}.` : 'Le projet ou une décision a changé depuis : préparez-la de nouveau.'}</p><Bouton petit variante="nu" empeche={fermee} isPending={occupe} onPress={() => agir('rouvrir')}>Rouvrir la préparation</Bouton></div> : !fermee && <Numero valeur={numero} changer={setSaisi} />}</> },
    ...(enService ? [{ titre: 'Essai sur une copie des données', faite: essaye, corps: <Essai m={m} ouverte={faite && !fermee} /> }] : []),
    { titre: 'Mise en service', faite: false, corps: <Aide>Faite par l'exploitant, hors du studio. La date sera notée ici, et la version ne pourra plus changer.</Aide> },
  ];
  return (
    <Decision titre={`Version ${numero}`} etat={faite ? <Marque ton="ajoute">Préparée</Marque> : <Marque>En préparation</Marque>} phrase={enServiceDepuis(m)}
      changements={<><Brouillon m={m} /><Etapes rangs={rangs} /></>} titreEffet="Effet sur les données" effet={effet}
      compte={faite ? (enService && !essaye ? 'Prochaine étape : l\'essai sur une copie des données, chez l\'exploitant.' : 'La version est prête. L\'exploitant peut l\'installer.') : raison ?? 'Prête à être préparée.'}
      decision={!faite && <Bouton variante="principal" empeche={raison} isPending={occupe} onPress={() => agir('preparer')}>{preparee ? 'Préparer de nouveau' : 'Préparer la version'}</Bouton>} />
  );
}

// ---- Avec une fabrique : la version se fabrique et se télécharge ---------------------------------------------------

function Paquet({ r, bon }: { r: any; bon?: string }) {
  if (!r.present) return <Aide>Le fichier n'est plus gardé par le studio. Une version en service se retrouve chez l'exploitant ; une autre se fabrique de nouveau.</Aide>;
  return (
    <>
      <p><strong>{r.nom}</strong><small className="sous-ligne">{taille(r.taille)} · Fabriquée le {date(r.fini)}, demandée par {r.par.nom}. {r.reserves ? `Conforme avec ${pluriel(r.reserves, 'réserve')}.` : 'Conforme.'}</small></p>
      {bon === r.id && <p><a href="#/bon">Lire le bon de livraison</a></p>}
      <Replie titre="Ce que contient le fichier, et ce qu'il faut pour l'installer" niveau={3}>
        <ul className="puces"><li>L'application prête à lancer, avec sa base de données, sa sauvegarde et un mode d'emploi pas à pas</li><li>Le bon de livraison, la liste des composants et les empreintes de contrôle</li></ul>
        <Aide>Pour l'installer : un serveur Linux avec Docker, un nom d'adresse, et un fournisseur d'identité (par exemple Keycloak) pour les comptes des utilisateurs. Le jeu d'essai n'est pas dans le fichier. Pour seulement voir l'application, « Essayer » suffit.</Aide>
      </Replie>
    </>
  );
}
const adresseDuFichier = (r: any) => `${adresseProjetWeb()}/fabrication/fichier?version=${encodeURIComponent(r.version)}`;
const Telecharger = ({ r, principal }: { r: any; principal?: boolean }) => <a className={`bouton est-${principal ? 'principal' : 'simple'}`} href={adresseDuFichier(r)} download><span>Télécharger</span></a>;

function Fabrication({ m, f, w, effet }: { m: any; f: any; w: ProjetWeb; effet: ReactNode }) {
  const { data: projet } = useProjet();
  const [saisi, setSaisi] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const { demande: d, resultat: r, enService: s, publiee } = f;
  const responsable = w.droit === 'responsable' && !w.archive;
  const bon = projet?.bon?.id;
  const agir = async (chemin: string, corps: unknown = {}) => { await rangerReponse(CLE_FABRIQUE, await appelerStudio('POST', `${adresseProjetWeb()}/fabrication${chemin}`, corps)); await relireLeReste(); };
  const lancer = (chemin: string, corps?: unknown) => { setOccupe(true); message.poser(null); void agir(chemin, corps).then(() => setSaisi(null), (e) => { direEchec('Action impossible')(e); void clientRequetes.invalidateQueries({ queryKey: CLE_FABRIQUE }); }).finally(() => setOccupe(false)); };

  // Rien n'a changé depuis la version en service.
  if (m.enService && m.inchange && !d && !r) {
    return (
      <Decision titre={`Version ${m.enService.version}`} etat={<Marque ton="ajoute">En service</Marque>} phrase={`En service depuis le ${date(m.enService.depuis)}.`} changements={<><Brouillon m={m} />
        <Etapes rangs={[
          { titre: 'Fabriquer la version', faite: true, corps: s ? <><p>Fabriquée à partir de {quelleVersion(s.contenu)}.</p><Frise rangs={s.etapes} /></> : <Aide>Elle a été préparée avant que ce studio ne fabrique les versions.</Aide> },
          { titre: 'Télécharger', faite: true, corps: s?.present ? <><Paquet r={s} bon={bon} /><div className="gestes"><Telecharger r={s} /></div></> : <Aide>Son fichier n'est pas gardé ici : l'exploitant en a un exemplaire.</Aide> },
          { titre: TITRE, faite: true, corps: <p>{s?.declaree ? `Déclarée en service le ${date(s.declaree.le)} par ${s.declaree.par.nom}.` : 'La version est en service.'}</p> }]} /></>}
        titreEffet="Effet sur les données" effet={effet} compte="Publiez un changement pour préparer la version suivante." decision={<LienBouton href="#/versions">Versions publiées</LienBouton>} />
    );
  }

  const prete = r?.etat === 'prete' ? r : null;
  const change = Boolean(prete) && !(m.preparee?.aJour && m.preparee.version === prete.version);
  const numero = d?.version ?? (prete && !change ? prete.version : saisi ?? r?.version ?? numeroPropose(m));
  const arret = empechement(w, m, f);
  const aFabriquer = !d && (!prete || change || !prete.present);
  const attente = d?.etat === 'en-attente';
  const installable = Boolean(prete?.present && !change && (!m.enService || m.repetition?.valable));
  // En bas, un seul geste à la fois : une fois la version installable, son fichier se télécharge depuis son étape.
  const dansLEtape = installable && responsable;
  const declarer = () => void confirmer({
    titre: `La version ${prete.version} est-elle installée ?`, verbe: 'Oui, elle est en service', note: 'Elle sera marquée « en service » à la date d\'aujourd\'hui et ne pourra plus être fabriquée de nouveau. Le studio n\'agit pas sur votre serveur.',
    faire: async () => { await agir('/en-service', { version: prete.version }); message.poser({ ton: 'succes', titre: `Version ${prete.version} en service`, texte: 'Le studio garde la date. Publiez un changement pour préparer la version suivante.' }); },
  });
  const formulaire = aFabriquer && responsable && <Numero valeur={numero} changer={setSaisi} />;
  const autre = publiee && prete && publiee.numero !== prete.contenu.numero;
  const fabriquer: ReactNode = d ? <><p role="status">{attente ? (f.enMarche ? `En attente : la version ${d.version} partira dès que la fabrique sera libre.` : `La version ${d.version} attend que la fabrique réponde.`) : `Fabrication de la version ${d.version}, demandée le ${date(d.le)}. Vous pouvez continuer à travailler ou fermer cette page.`}</p>{!attente && <Frise rangs={d.etapes} />}</>
    : r?.etat === 'echec' ? <><Alerte ton="erreur" titre={titreDEchec(r)}><p>{r.echecs?.total ? 'Rien n\'est à télécharger. Corrigez le projet, publiez-le, puis fabriquez de nouveau.' : 'Rien n\'est à télécharger. Fabriquez de nouveau ; si cela recommence, prévenez l\'administrateur du studio.'}</p></Alerte><Frise rangs={r.etapes} />{r.echecs?.lignes.length ? <Echecs echecs={r.echecs} /> : r.message && <Aide>Ce que dit la fabrique : {r.message}</Aide>}{formulaire}</>
      : prete ? <><p>Fabriquée à partir de {quelleVersion(prete.contenu)}.</p>{change && <Alerte titre={autre ? 'Le projet a été publié de nouveau depuis cette fabrication' : 'Le projet a changé depuis cette fabrication'}><p>{autre ? `Le fichier ci-dessous ne contient pas « ${publiee.phrase} », publié le ${date(publiee.date)}.` : 'Une décision a changé : le fichier ci-dessous ne la contient pas.'} Tant que la {prete.version} n'est pas en service, la nouvelle fabrication la remplace.</p></Alerte>}<Frise rangs={prete.etapes} />{formulaire}</>
        : <>{publiee && <p>Elle contiendra {quelleVersion(publiee)}.</p>}<Aide>{m.enService ? `Les utilisateurs continuent en ${m.enService.version} pendant ce temps. ` : ''}Compter quelques minutes. Une version ne se télécharge que si toutes les vérifications ont réussi.</Aide>{formulaire}</>;
  const rangs: Rang[] = [
    ...(m.enService ? [{ ...ceQuiChange(m), corps: <><p>{resumeDeLEffet(m)}.</p>{s?.present && <Replie titre={`La version ${s.version}, en service`} niveau={3}><Paquet r={s} bon={bon} /><div className="gestes"><Telecharger r={s} /></div></Replie>}</> }, { titre: 'Questions sur les données', faite: !m.enAttente, corps: <Questions m={m} /> }] : []),
    { titre: 'Fabriquer la version', faite: Boolean(prete) && !change && !d, corps: fabriquer },
    { titre: 'Télécharger', faite: Boolean(prete) && !change && !d, corps: prete ? <><Paquet r={prete} bon={bon} />{dansLEtape && <div className="gestes"><Telecharger r={prete} /></div>}</> : <Aide>Le fichier sera proposé ici dès que la fabrication aura réussi.</Aide> },
    ...(m.enService ? [{ titre: 'Essai sur une copie des données', faite: Boolean(m.repetition?.valable), corps: <Essai m={m} ouverte={Boolean(prete) && !change && responsable} /> }] : []),
    { titre: TITRE, faite: false, corps: <Aide>{!installable ? (m.enService ? 'Se déclare ici une fois l\'essai sans écart et la version installée.' : 'Se déclare ici une fois l\'application installée sur le serveur.') : responsable ? 'Une fois l\'application installée et vérifiée sur le serveur, dites-le ici : la version ne changera plus, et la prochaine sera préparée comme une mise à jour, sans perdre les données.' : 'Un responsable la déclarera ici une fois installée.'}</Aide> },
  ];
  const compte = d ? (attente ? 'La demande attend son tour.' : 'Fabrication en cours.') : aFabriquer ? arret ?? 'Prête à être fabriquée.' : !responsable ? 'La version se télécharge. Un responsable la déclarera en service.' : installable ? 'La version est prête à être installée.' : 'Prochaine étape : l\'essai sur une copie des données, chez l\'exploitant.';
  return (
    <Decision titre={`Version ${prete && change ? prete.version : numero}`} etat={<Marque ton={d ? 'accent' : prete ? 'ajoute' : r ? 'retire' : 'neutre'}>{d ? 'Fabrication demandée' : prete ? 'Fabriquée, pas encore en service' : r ? 'Fabrication en échec' : 'En préparation'}</Marque>} phrase={enServiceDepuis(m)}
      changements={<>{!f.enMarche && <Alerte ton="attention" titre="La fabrique du studio ne répond pas"><p>Aucune version ne peut être fabriquée pour l'instant. Prévenez l'administrateur du studio. Le reste du studio fonctionne.</p></Alerte>}<Brouillon m={m} /><Etapes rangs={rangs} /></>}
      titreEffet="Effet sur les données" effet={effet} compte={compte}
      decision={<>
        {d && responsable && <Bouton isPending={occupe} onPress={() => lancer('/arreter')}>{attente ? 'Retirer de la file' : 'Arrêter la fabrication'}</Bouton>}
        {prete?.present && !dansLEtape && <Telecharger r={prete} principal={!aFabriquer} />}
        {aFabriquer && responsable && <Bouton variante="principal" empeche={arret} isPending={occupe} onPress={() => lancer('', { version: numero.trim() })}>{r ? 'Fabriquer de nouveau' : 'Fabriquer la version'}</Bouton>}
        {installable && responsable && !d && <Bouton variante="principal" onPress={declarer}>La version est installée…</Bouton>}
      </>} />
  );
}

export default function MiseEnService() {
  const { vue } = useRoute();
  const w = useWeb();
  const fabrique = Boolean(PROJET_WEB && w?.fabrique);
  const { data: m, error } = useMiseAJour('projet');
  const fermee = useFermee();
  const lue = useQuery({ queryKey: CLE_FABRIQUE, queryFn: () => appelerStudio('GET', `${adresseProjetWeb()}/fabrication`), refetchOnMount: 'always', enabled: fabrique, refetchInterval: (q) => ((q.state.data as any)?.demande ? RYTHME : false) });
  const f = lue.data as any;
  const versions = f && JSON.stringify([f.demande, f.resultat, f.enService].map((x) => x?.id));
  const avant = useRef(versions);
  useEffect(() => { if (avant.current && versions !== avant.current) void relireLeReste(); avant.current = versions; }, [versions]);
  // L'adresse « Effet sur les données » mène à cette partie de la page.
  const prete = Boolean(m && (!fabrique || f));
  useEffect(() => { if (vue === 'effet' && prete) document.querySelector('.decision-effet')?.scrollIntoView({ block: 'start' }); }, [vue, prete]);

  if (error || lue.error) return <Page titre={TITRE}><Alerte ton="attention" titre={error ? 'Aucune version ne peut être préparée' : 'La fabrication ne se lit pas'}><p>{((error ?? lue.error) as Error).message}</p></Alerte></Page>;
  if (PROJET_WEB && !w) return <Page titre={TITRE}><Silhouette annonce="Lecture du projet…" /></Page>;
  if (!prete) return <Page titre={TITRE}><Silhouette annonce="Lecture de la version…" /></Page>;
  if (fabrique && !f.publiee && !f.enService && !f.resultat && !f.demande) return <Page titre={TITRE} phrase="Fabriquer l'application et la télécharger."><Vide titre="Rien à fabriquer pour l'instant" action={<LienBouton href="#/brouillon">Voir le brouillon</LienBouton>}><p>Une version se fabrique à partir du projet publié. Publiez-le une première fois, puis revenez ici.</p></Vide></Page>;
  const effet = <><h2>Effet sur les données</h2><EffetDonnees etat="projet" fermee={fermee} /></>;
  return fabrique ? <Fabrication m={m} f={f} w={w!} effet={effet} /> : <Preparation m={m} fermee={fermee ?? (w && w.droit !== 'responsable' ? 'Un responsable du projet prépare les versions.' : null)} effet={effet} />;
}
