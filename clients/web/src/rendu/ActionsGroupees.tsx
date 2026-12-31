// Barre d'actions d'une sélection : combien de dossiers chaque action peut traiter, confirmation, avancement, arrêt et
// compte rendu (docs/conception-actions-groupees.md, M5 à M7). Sert aux listes et à « Mes tâches ».
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Form, Modal, Tooltip } from 'antd';
import { CloseOutlined, LoadingOutlined } from '@ant-design/icons';
import { estErreurApi } from '../api/client';
import type { Enregistrement, Reference, Valeurs } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { apresRelecture, compter, traiter, type ActionGroupee, type Bilan, type Dossier, type DossierLaisse, type Verification } from '../modele/actionsGroupees';
import { enAttenteDApprobation, suiteEnAttente } from '../modele/issueDActe';
import { corpsDEcriture, estVide } from '../modele/valeurs';
import { cles, traitementEnCours } from '../outils';
import { GardeDuTraitement } from './GardeDuTraitement';
import { Saisie } from './Saisie';

export interface ProprietesDActions {
  /** Dossiers cochés. */
  nombre: number;
  actions: ActionGroupee[];
  /** Texte d'un bouton, quand le nom de l'action ne suffit pas. */
  libelle?(a: ActionGroupee): string;
  /** Lit ce que l'action ferait, quand la liste ne le dit pas. */
  preparer?(a: ActionGroupee): Promise<ActionGroupee>;
  vider(): void;
  /** Un dossier vient d'être traité. */
  fait(a: ActionGroupee, id: string): void;
  /** Le traitement est fini : ces dossiers n'ont pas abouti, il faut les relire. */
  finir(a: ActionGroupee, ids: string[]): void | Promise<void>;
  /** Prévient du début et de la fin d'un traitement. */
  suivre(enCours: boolean): void;
  /** La page a déjà une garde de navigation. */
  gardee: boolean;
}

const nonAboutis = (b: Bilan): string[] => [...b.refuses, ...b.aVerifier, ...b.restants].map((d) => d.id);
const NOMS_MONTRES = 4;
const LIGNES_MONTREES = 10;

export function ActionsGroupees({ nombre, actions, libelle, preparer, vider, fait, finir, suivre, gardee }: ProprietesDActions) {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const memoire = useQueryClient();
  const { message } = App.useApp();
  const [lecture, setLecture] = useState<string | null>(null);
  const [aConfirmer, setAConfirmer] = useState<ActionGroupee | null>(null);
  const [cours, setCours] = useState<{ action: ActionGroupee; n: number; sur: number; arret: boolean } | null>(null);
  const [rendu, setRendu] = useState<{ action: ActionGroupee; bilan: Bilan } | null>(null);
  const continuer = useRef(true);
  /** Dossiers qui attendent un accord depuis que la personne les a envoyés. */
  const attendent = useRef(new Set<string>());
  const montee = useRef(true);
  // Un traitement dure plus d'un dessin : il parle toujours à la liste du moment.
  const liste = useRef({ fait, finir });
  liste.current = { fait, finir };
  useEffect(() => {
    montee.current = true;
    return () => { montee.current = false; continuer.current = false; };
  }, []);
  const enCours = cours !== null;
  useEffect(() => { suivre(enCours); }, [enCours, suivre]);
  useEffect(() => {
    if (!enCours) return undefined;
    const avertir = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', avertir);
    return () => window.removeEventListener('beforeunload', avertir);
  }, [enCours]);

  const demander = async (a: ActionGroupee) => {
    if (!preparer) { setAConfirmer(a); return; }
    setLecture(a.cle);
    try {
      const prete = await preparer(a);
      if (montee.current) setAConfirmer(prete);
    } catch (e) {
      message.error(estErreurApi(e) ? e.detail : "Ces éléments n'ont pas pu être lus");
    } finally {
      setLecture(null);
    }
  };

  const noter = (a: ActionGroupee, d: Dossier, apres: Enregistrement) => { if (enAttenteDApprobation(a.transition, apres)) attendent.current.add(d.id); };
  const suiteDe = (b: Bilan) => suiteEnAttente(b.faits.filter((d) => attendent.current.has(d.id)).length, b.faits.length);

  const verifier = async (a: ActionGroupee, d: Dossier): Promise<Verification> => {
    try {
      const attribut = meta.workflows.find((w) => w.entity === a.entite && w.transitions.includes(a.transition))?.stateField;
      const relu = await api.lire(a.entite, d.id);
      const etat = apresRelecture(relu, d, a, attribut);
      if (etat === 'fait') noter(a, d, relu);
      return etat;
    } catch {
      return 'inconnu';
    }
  };

  const conclure = async (action: ActionGroupee, bilan: Bilan) => {
    const enregistres = `${action.transition.label} : enregistré pour ${compter(meta, action.entite, bilan.faits.length)}`;
    const suite = suiteDe(bilan);
    const entier = bilan.arret === null && bilan.refuses.length === 0;
    void memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
    if (!montee.current) {
      // La page est quittée : il reste à dire où l'on s'est arrêté.
      message.warning(`${enregistres} sur ${action.possibles.length}${suite}`, 10);
      return;
    }
    setCours(null);
    if (entier) message.success(`${enregistres}${suite}`);
    else setRendu({ action, bilan });
    await liste.current.finir(action, nonAboutis(bilan));
  };

  const lancer = async (action: ActionGroupee, valeurs: Valeurs) => {
    const membres = meta.entities[action.entite]?.members ?? {};
    const values = corpsDEcriture(meta, membres, valeurs, Object.keys(valeurs));
    continuer.current = true;
    attendent.current = new Set();
    setAConfirmer(null);
    setCours({ action, n: 0, sur: action.possibles.length, arret: false });
    const liberer = traitementEnCours.commencer();
    let dits = 0;
    const bilan = await traiter(action.possibles, {
      envoyer: async (d) => { noter(action, d, await api.declencher(action.entite, d.id, action.transition.id, { values, _version: d.version })); },
      verifier: (d) => verifier(action, d),
      continuer: () => continuer.current,
      avancer: (b) => {
        if (!montee.current) return;
        for (const d of b.faits.slice(dits)) liste.current.fait(action, d.id);
        dits = b.faits.length;
        setCours((c) => c && { ...c, n: b.faits.length + b.refuses.length });
      },
    });
    liberer();
    if (montee.current) for (const d of bilan.faits.slice(dits)) liste.current.fait(action, d.id);
    await conclure(action, bilan);
  };

  /** Après une coupure : relit ce dont on ne sait rien, sans rien renvoyer. */
  const reverifier = async () => {
    if (!rendu) return;
    const { action, bilan } = rendu;
    const etats = await Promise.all(bilan.aVerifier.map((d) => verifier(action, d)));
    const quels = (v: Verification) => bilan.aVerifier.filter((_, i) => etats[i] === v);
    for (const d of quels('fait')) liste.current.fait(action, d.id);
    const suite: Bilan = { ...bilan, faits: [...bilan.faits, ...quels('fait')], restants: [...quels('intact'), ...bilan.restants], aVerifier: quels('inconnu') };
    void memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
    if (suite.aVerifier.length) message.warning("L'état de cet élément n'a pas pu être confirmé : ouvrez-le avant de décider");
    else message.info(`${action.transition.label} : ${quels('fait').length ? 'la demande avait bien abouti' : "rien n'avait été enregistré"} pour « ${bilan.aVerifier[0]!.nom} »`, 6);
    setRendu(suite.aVerifier.length ? { action, bilan: suite } : null);
    await liste.current.finir(action, nonAboutis(suite));
  };

  return (
    <>
      {enCours && !gardee ? <GardeDuTraitement /> : null}
      {nombre > 0 || enCours ? (
        <div className="df-selection" role="toolbar" aria-label="Actions sur la sélection">
          {cours ? (
            <>
              <progress max={cours.sur} value={cours.n} aria-label="Avancement" />
              <span role="status">{cours.action.transition.label} : {cours.n} sur {cours.sur}</span>
              <Button disabled={cours.arret} onClick={() => { continuer.current = false; setCours((c) => c && { ...c, arret: true }); }}>{cours.arret ? 'Arrêt après ce dossier' : 'Arrêter'}</Button>
            </>
          ) : (
            <>
              <span className="df-selection-compte" role="status">Sélection : <b>{nombre}</b></span>
              {actions.map((a, i) => (
                <BoutonDAction key={a.cle} action={a} texte={libelle ? libelle(a) : texteDuBouton(a, nombre)} premier={i === 0} lecture={lecture === a.cle} occupe={lecture !== null} demander={() => void demander(a)} />
              ))}
              {actions.length === 0 ? <span className="df-discret">Aucune action commune n'est possible maintenant</span> : null}
              <Button type="text" className="df-selection-vider" icon={<CloseOutlined aria-hidden />} aria-label="Tout désélectionner" onClick={vider} />
            </>
          )}
        </div>
      ) : null}
      {aConfirmer ? <Confirmation action={aConfirmer} lancer={(v) => void lancer(aConfirmer, v)} fermer={() => setAConfirmer(null)} /> : null}
      {rendu ? <CompteRendu suite={suiteDe(rendu.bilan)} {...rendu} verifier={reverifier} fermer={() => setRendu(null)} /> : null}
    </>
  );
}

const texteDuBouton = (a: ActionGroupee, nombre: number) => `${a.transition.label}${a.transition.requires?.length ? '…' : ''}${a.possibles.length > 0 && a.possibles.length < nombre ? ` · ${a.possibles.length}` : ''}`;

function BoutonDAction({ action, texte, premier, lecture, occupe, demander }: { action: ActionGroupee; texte: string; premier: boolean; lecture: boolean; occupe: boolean; demander(): void }) {
  const motif = action.possibles.length === 0 ? action.laisses[0]?.motif ?? null : null;
  const danger = action.transition.reject === true;
  const bouton = (
    <Button type={premier && !danger ? 'primary' : 'default'} danger={danger} disabled={motif !== null || occupe} aria-description={motif ?? undefined} data-transition={action.transition.id}
      icon={lecture ? <LoadingOutlined /> : undefined} aria-busy={lecture || undefined} onClick={demander}>{texte}</Button>
  );
  return motif ? <Tooltip title={motif}><span className="df-transition-indisponible" tabIndex={0}>{bouton}</span></Tooltip> : bouton;
}

function Confirmation({ action, lancer, fermer }: { action: ActionGroupee; lancer(valeurs: Valeurs): void; fermer(): void }) {
  const { api } = useSocle();
  const { meta } = useApplication();
  const { transition, entite, possibles, laisses } = action;
  const membres = meta.entities[entite]?.members ?? {};
  const exiges = (transition.requires ?? []).filter((nom) => membres[nom]);
  const [valeurs, setValeurs] = useState<Valeurs>(() => Object.fromEntries(exiges.map((nom) => [nom, null])));
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [controle, setControle] = useState(false);
  const combien = compter(meta, entite, possibles.length);

  const valider = async () => {
    const manquants = exiges.filter((nom) => estVide(typeof valeurs[nom] === 'string' ? (valeurs[nom] as string).trim() : valeurs[nom]));
    setErreurs(Object.fromEntries(manquants.map((nom) => [nom, `« ${membres[nom]!.label} » est obligatoire`])));
    if (manquants.length) return;
    if (exiges.length) {
      // Une valeur refusée le serait sur chaque dossier : on l'apprend sur le premier, à blanc.
      setControle(true);
      try {
        const premier = possibles[0]!;
        const refus = await api.validerTransition(entite, premier.id, transition.id, { values: corpsDEcriture(meta, membres, valeurs, exiges), _version: premier.version });
        const surPlace = Object.fromEntries(refus.flatMap((e) => { const nom = e.path.split('.')[0]!; return exiges.includes(nom) ? [[nom, e.message]] : []; }));
        if (Object.keys(surPlace).length) { setErreurs(surPlace); return; }
      } catch (e) {
        // Refus propre à ce dossier : le traitement le dira. Panne : rien ne part.
        if (!estErreurApi(e) || e.status === 0 || e.status >= 500 || e.status === 401) {
          setErreurs({ _: estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite." });
          return;
        }
      } finally {
        setControle(false);
      }
    }
    lancer(valeurs);
  };

  return (
    <Modal
      open
      className="df-fenetre-groupee"
      title={`${transition.label} ${combien} ?`}
      okText={transition.label}
      cancelText="Ne rien faire"
      okButtonProps={{ danger: transition.reject || action.definitive, disabled: possibles.length === 0 || controle, icon: controle ? <LoadingOutlined /> : undefined }}
      onOk={() => void valider()}
      onCancel={fermer}
      mask={{ closable: false }}
      destroyOnHidden
    >
      {erreurs._ ? <Alert className="df-alerte-de-tete" type="error" showIcon title={erreurs._} /> : null}
      {possibles.length ? (
        <p>
          {possibles.slice(0, NOMS_MONTRES).map((d) => d.nom).join(', ')}
          {possibles.length > NOMS_MONTRES ? ` et ${possibles.length - NOMS_MONTRES} autre${possibles.length > NOMS_MONTRES + 1 ? 's' : ''}` : ''}.
          {' '}Chaque dossier est traité séparément, à votre nom.{action.definitive ? ' Cette action est définitive.' : ''}
        </p>
      ) : <p>Cette action n'est plus possible sur ces éléments.</p>}
      {laisses.length ? <ListeDeDossiers titre={`${laisses.length === 1 ? 'Sera laissé' : 'Seront laissés'} de côté : ${laisses.length}`} dossiers={laisses} /> : null}
      <Form layout="vertical" component="div">
        {exiges.map((nom, rang) => (
          <Form.Item key={nom} label={membres[nom]!.label} htmlFor={`df-groupe-${nom}`} required validateStatus={erreurs[nom] ? 'error' : undefined} help={erreurs[nom]} extra={possibles.length > 1 ? `La même valeur sera enregistrée sur ces ${compter(meta, entite, possibles.length)}.` : undefined}>
            <Saisie
              id={`df-groupe-${nom}`}
              membre={{ ...membres[nom]!, access: 'write' }}
              entite={entite}
              valeur={valeurs[nom]}
              onChange={(v) => { setValeurs((avant) => ({ ...avant, [nom]: v })); setErreurs((avant) => Object.fromEntries(Object.entries(avant).filter(([n]) => n !== nom))); }}
              invalide={Boolean(erreurs[nom])}
              obligatoire
              lignes={rang === 0 ? 3 : undefined}
            />
          </Form.Item>
        ))}
      </Form>
    </Modal>
  );
}

const TITRES_D_ARRET: Record<Exclude<Bilan['arret'], null | 'personne'>, string> = {
  reseau: "La connexion s'est interrompue",
  session: 'Votre session a expiré',
  panne: "Le traitement s'est arrêté",
};

function CompteRendu({ action, bilan, suite, verifier, fermer }: { action: ActionGroupee; bilan: Bilan; suite: string; verifier(): Promise<void>; fermer(): void }) {
  const { meta } = useApplication();
  const [relit, setRelit] = useState(false);
  const { faits, refuses, aVerifier, restants, arret } = bilan;
  const resultat = `${action.transition.label} : enregistré pour ${faits.length} sur ${compter(meta, action.entite as Reference, action.possibles.length)}${suite}`;
  const titre = arret === null || arret === 'personne' ? resultat : TITRES_D_ARRET[arret];
  return (
    <Modal
      open
      className="df-fenetre-groupee"
      title={titre}
      onCancel={fermer}
      mask={{ closable: false }}
      footer={aVerifier.length ? [
        <Button key="fermer" onClick={fermer}>Fermer</Button>,
        <Button key="verifier" type="primary" autoFocus disabled={relit} icon={relit ? <LoadingOutlined /> : undefined} onClick={() => { setRelit(true); void verifier().finally(() => setRelit(false)); }}>Vérifier et relire la liste</Button>,
      ] : [<Button key="compris" type="primary" autoFocus onClick={fermer}>Compris</Button>]}
    >
      {titre === resultat ? null : <p>{resultat}. Rien ne sera renvoyé sans vous.</p>}
      {refuses.length ? <ListeDeDossiers titre="Refus de l'application" dossiers={refuses} /> : null}
      {aVerifier.length ? <ListeDeDossiers titre="À vérifier" dossiers={aVerifier.map((d) => ({ ...d, motif: "la demande est partie, la réponse n'est pas revenue." }))} /> : null}
      {restants.length ? <ListeDeDossiers titre={arret === 'personne' ? 'Pas encore traités : vous avez arrêté' : 'Pas encore traités'} dossiers={restants} /> : null}
      <p>Ce qui n'a pas abouti reste coché tant que la liste le montre.</p>
    </Modal>
  );
}

function ListeDeDossiers({ titre, dossiers }: { titre: string; dossiers: (Dossier & Partial<Pick<DossierLaisse, 'motif'>>)[] }) {
  return (
    <>
      <h3 className="df-fenetre-groupee-titre">{titre}</h3>
      <ul>
        {dossiers.slice(0, LIGNES_MONTREES).map((d) => <li key={d.id}>{d.nom}{d.motif ? <span className="df-discret"> : {d.motif}</span> : null}</li>)}
        {dossiers.length > LIGNES_MONTREES ? <li className="df-discret">et {dossiers.length - LIGNES_MONTREES} de plus</li> : null}
      </ul>
    </>
  );
}
