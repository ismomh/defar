// Composant « button » et ses ajouts de la plateforme : operation, transition, screen. Un bouton
// n'apparaît que si son action est permise MAINTENANT sur l'enregistrement affiché ; une transition
// dont seule la condition n'est pas remplie est montrée désactivée, avec son motif.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Alert, App, Button, Dropdown, Form, Modal, Tooltip } from 'antd';
import { estErreurApi } from '../api/client';
import type { Enregistrement, FormatDExport, Valeurs } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { titreDe } from '../ecrans/Approbation';
import { texteDIssue } from '../modele/issueDActe';
import { ecransDeLEntite, estFormulaire, tableauAExporter, tableauPrincipal, transitionDe } from '../modele/modele';
import { estVide } from '../modele/valeurs';
import { telecharger } from '../outils';
import { useAssistant, useEcran } from './contexte';
import { useRetourALaListe } from './etatDeListe';
import { icone } from './icones';
import { DownOutlined, LoadingOutlined } from '@ant-design/icons';

/**
 * Attente dessinée par le client plutôt que par la propriété loading d'Ant Design, qui restait parfois
 * active après la réponse et rendait le bouton sourd aux clics.
 */
const enAttente = (actif: boolean, icon: ReactNode) => ({ icon: actif ? <LoadingOutlined /> : icon, 'aria-busy': actif || undefined });
import { booleen, texte, type Composant } from './noeuds';
import { Contenu, texteDeContenu } from './Rendu';
import { Saisie } from './Saisie';

/** Ce qui suit une action : retour à la liste (ou fermeture du panneau), écran de l'enregistrement créé, fin d'un assistant. */
function useSuites(ecranCible?: string) {
  const { meta } = useApplication();
  const ecran = useEcran();
  const assistant = useAssistant();
  const retour = useRetourALaListe();
  const f = ecran.formulaire;
  const retourALaListe = () => {
    if (ecran.panneau) ecran.panneau.quitter();
    else ecran.aller(retour.adresse, { remplacer: true, etat: retour.etat });
  };
  /**
   * Après une création : l'écran du bouton (screen) s'il est servi ; depuis un assistant, sinon le premier
   * écran de l'enregistrement (formulaire d'abord) ; depuis un formulaire, l'enregistrement dans ce formulaire.
   */
  const apresCreation = (cree: Enregistrement) => {
    const cible = ecranCible && meta.screens[ecranCible] ? ecranCible
      : ecran.ecran.template === 'wizard' && f ? ecransDeLEntite(meta, f.entite).find((r) => meta.screens[r]?.template !== 'wizard') ?? ecran.ref
        : ecran.ref;
    ecran.aller(estFormulaire(meta.screens[cible] ?? ecran.ecran) || meta.screens[cible]?.template === 'masterDetail' ? adresses.enregistrement(cible, cree.id) : adresses.ecran(cible), { remplacer: true });
  };
  /** Dans un assistant, un bouton de fin fait d'abord valider la dernière étape. */
  const finPermise = async () => (assistant ? assistant.verifierLaFin() : true);
  return { retourALaListe, apresCreation, finPermise };
}

export function Bouton({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const ecran = useEcran();
  const assistant = useAssistant();
  const naviguer = useNavigate();
  const { modal } = App.useApp();

  const operation = texte(c, 'operation');
  const transition = texte(c, 'transition');
  const ecranCible = texte(c, 'screen');
  const ouvre = texte(c, 'opens');
  const lien = texte(c, 'href');
  const f = ecran.formulaire;
  const enr = f?.enregistrement ?? null;
  const libelle = texteDeContenu(c.contenu);

  const apparence = {
    type: booleen(c, 'primary') ? 'primary' as const : booleen(c, 'ghost') ? 'text' as const : 'default' as const,
    danger: booleen(c, 'danger'),
    block: booleen(c, 'block'),
    icon: icone(texte(c, 'icon'), false),
    // Occupé : une écriture du formulaire, ou la vérification d'une étape de l'assistant (double clic).
    disabled: booleen(c, 'disabled') || (f?.occupation !== null && f?.occupation !== undefined) || Boolean(assistant?.occupe),
    'aria-label': libelle === '' ? texte(c, 'title') ?? texte(c, 'icon') : undefined,
    title: texte(c, 'title'),
    // Repères stables pour les parcours automatisés : l'action que porte le bouton.
    'data-operation': operation,
    'data-transition': transition,
  };
  const contenu: ReactNode = c.contenu.length ? <Contenu noeuds={c.contenu} /> : null;
  const { retourALaListe, apresCreation, finPermise } = useSuites(ecranCible);
  const retour = useRetourALaListe();

  // ---- transition du workflow
  if (transition) return <BoutonDeTransition transition={transition} apparence={apparence} libelle={libelle} contenu={contenu} ecranCible={ecranCible} />;

  // ---- opération
  if (operation === 'create') {
    const cible = ecranCible && meta.screens[ecranCible] ? ecranCible : ecran.ref;
    const entite = meta.screens[cible]?.entity ?? ecran.entite;
    if (!entite || !meta.entities[entite]?.create) return null;
    return <Button {...apparence} onClick={() => void naviguer(adresses.creation(cible))}>{contenu ?? 'Ajouter'}</Button>;
  }
  if (operation === 'save') {
    if (!f || f.chargement || !(f.creation ? f.definition.create : enr?._allowed?.update)) return null;
    const enregistrer = async () => {
      if (!(await finPermise())) return;
      const resultat = await f.enregistrer({ dejaValide: assistant !== null });
      if (!resultat) return;
      // Formulaire généré sur un écran de liste : on revient à la liste. Sinon on reste sur l'enregistrement
      // (depuis un assistant : l'écran du bouton, ou le formulaire de l'enregistrement).
      if (ecran.ecran.template === 'list') retourALaListe();
      else if (f.creation) apresCreation(resultat);
    };
    return <Button {...apparence} {...enAttente(f.occupation === 'save', apparence.icon)} disabled={apparence.disabled && f.occupation !== 'save'} onClick={() => void enregistrer()}>{contenu ?? 'Enregistrer'}</Button>;
  }
  if (operation === 'delete') {
    if (!f || !enr?._allowed?.delete) return null;
    const supprimer = () => {
      modal.confirm({
        title: `Supprimer « ${enr._display ?? f.definition.label.singular} » ?`,
        content: 'Cette suppression est définitive.',
        okText: 'Supprimer',
        cancelText: 'Conserver',
        okButtonProps: { danger: true },
        onOk: async () => { await f.supprimer(retourALaListe); },
      });
    };
    return <Button {...apparence} danger {...enAttente(f.occupation === 'delete', apparence.icon)} disabled={apparence.disabled && f.occupation !== 'delete'} onClick={supprimer}>{contenu ?? 'Supprimer'}</Button>;
  }
  if (operation === 'cancel') {
    if (!f) return null;
    const annuler = () => {
      if (ecran.selection && !f.creation) f.abandonner();
      else if (ecran.panneau) ecran.panneau.fermer();
      else void naviguer(retour.adresse, { state: retour.etat });
    };
    return <Button {...apparence} onClick={annuler}>{contenu ?? 'Annuler'}</Button>;
  }
  if (operation === 'export') return <BoutonDExport apparence={apparence} contenu={contenu} cible={texte(c, 'target')} />;
  if (operation === 'print') return <Button {...apparence} onClick={() => window.print()}>{contenu ?? 'Imprimer'}</Button>;

  // ---- navigation
  if (ecranCible) {
    const cible = meta.screens[ecranCible];
    if (!cible) return null;
    const versEnregistrement = estFormulaire(cible) && cible.entity === ecran.entite && f?.id;
    return <Button {...apparence} onClick={() => void naviguer(versEnregistrement ? adresses.enregistrement(ecranCible, f.id!) : estFormulaire(cible) ? adresses.creation(ecranCible) : adresses.ecran(ecranCible))}>{contenu}</Button>;
  }
  if (ouvre) return <Button {...apparence} onClick={() => ecran.ouvrir(ouvre)}>{contenu}</Button>;
  if (lien && /^(https?:|mailto:)/i.test(lien)) return <Button {...apparence} href={lien} target={texte(c, 'target') ?? '_blank'} rel="noopener noreferrer">{contenu}</Button>;
  return <Button {...apparence}>{contenu}</Button>;
}

interface ApparenceDeBouton { danger: boolean; disabled: boolean; icon: ReactNode; [prop: string]: unknown }

/**
 * Export d'un tableau de l'écran : le serveur écrit le fichier, en Excel ou en CSV, avec les critères du
 * moment. Un serveur qui n'annonce aucun format laisse le navigateur écrire son CSV.
 */
function BoutonDExport({ apparence, contenu, cible }: { apparence: ApparenceDeBouton; contenu: ReactNode; cible?: string }) {
  const { api } = useSocle();
  const { meta } = useApplication();
  const ecran = useEcran();
  const { message } = App.useApp();
  const [enCours, setEnCours] = useState(false);
  const formats = (meta.exports ?? []).filter((f) => LIBELLES_DES_FORMATS[f]);

  const lancer = async (travail: () => Promise<void>) => {
    setEnCours(true);
    try {
      await travail();
    } catch (e) {
      message.error(estErreurApi(e) ? e.detail : "L'export n'a pas abouti");
    } finally {
      setEnCours(false);
    }
  };
  const sansTableau = () => { message.info("Cet écran n'a pas de liste à exporter"); };
  const parLeServeur = (format: FormatDExport) => {
    const tableau = tableauAExporter(ecran.contenu, cible);
    if (!tableau) { sansTableau(); return; }
    void lancer(async () => {
      // Un tableau pas encore affiché (onglet jamais ouvert) n'a pas de critère : il s'exporte en entier.
      const fichier = await api.exporter(ecran.ref, { format, table: cible, ...ecran.exportables.get(tableau)?.criteres });
      const nom = fichier.nom ?? `${ecran.ecran.title}.${format}`;
      telecharger(fichier.contenu, nom);
      message.success(`Fichier téléchargé : ${nom}`);
    });
  };
  const parLeNavigateur = () => {
    const tableau = tableauAExporter(ecran.contenu, cible) ?? (cible || !ecran.entite ? null : tableauPrincipal(ecran.ecran, ecran.entite, ecran.contenu));
    const enCsv = tableau ? ecran.exportables.get(tableau)?.enCsv : undefined;
    if (enCsv) void lancer(enCsv);
    else sansTableau();
  };

  const bouton = (
    <Button {...apparence} {...enAttente(enCours, apparence.icon)} disabled={apparence.disabled || enCours} onClick={formats.length ? undefined : parLeNavigateur}>
      {contenu ?? 'Exporter'}{formats.length ? <DownOutlined aria-hidden /> : null}
    </Button>
  );
  if (!formats.length) return bouton;
  return (
    <Dropdown trigger={['click']} disabled={apparence.disabled || enCours} menu={{ items: formats.map((f) => ({ key: f, label: LIBELLES_DES_FORMATS[f] })), onClick: ({ key }) => parLeServeur(key as FormatDExport) }}>
      {bouton}
    </Dropdown>
  );
}

const LIBELLES_DES_FORMATS: Record<FormatDExport, string> = { xlsx: 'Excel (.xlsx)', csv: 'CSV (.csv)' };

interface ProprietesDeTransition {
  transition: string;
  apparence: ApparenceDeBouton;
  libelle?: string;
  contenu?: ReactNode;
  ecranCible?: string;
  /** Choisie dans le menu d'une ligne : l'action part d'elle-même, sans bouton, et `finie` est appelée quand elle a abouti, échoué ou été abandonnée. */
  finie?: () => void;
}

/** Déclenche une transition du workflow : confirmation, saisie des attributs exigés, retour. */
export function BoutonDeTransition({ transition, apparence, libelle = '', contenu = null, ecranCible, finie }: ProprietesDeTransition) {
  const { meta, session } = useApplication();
  const ecran = useEcran();
  const assistant = useAssistant();
  const { modal, message } = App.useApp();
  const [fenetre, setFenetre] = useState(false);
  const { retourALaListe, apresCreation, finPermise } = useSuites(ecranCible);
  const f = ecran.formulaire;
  const enr = f?.enregistrement ?? null;
  const partie = useRef(false);
  const cliquerDOffice = useRef<(() => void) | null>(null);
  const prete = Boolean(f && !f.chargement);
  // Menu d'une ligne : l'action part une fois l'enregistrement lu ; s'il ne se lit plus, il n'y a rien à faire.
  useEffect(() => {
    if (!finie || !prete || partie.current) return;
    partie.current = true;
    if (cliquerDOffice.current) cliquerDOffice.current();
    else {
      message.info("Cette action n'est plus possible sur cet élément");
      finie();
    }
  }, [finie, message, prete]);

  if (!f || f.chargement) return null;
  const enCreation = f.creation;
  if (!enCreation && !enr) return null;
  const permis = enCreation ? f.permissionsDeCreation : enr!._allowed;
  const permise = permis?.transitions.includes(transition) ?? false;
  const motif = permis?.unavailable?.[transition];
  // Non permise : masquée, sauf si l'utilisateur a le droit de la déclencher mais que sa condition
  // n'est pas remplie (motif « condition ») : désactivée, le motif en infobulle. En création, les
  // transitions permises sont celles qui partent de l'état initial (GET …/defaults, _allowed).
  if (!permise && motif?.code !== 'condition') return null;
  const definition = transitionDe(meta, f.entite, transition);
  const exiges = definition?.transition.requires ?? [];
  const terminale = definition ? definition.workflow.final.includes(definition.transition.to) : false;
  const nom = libelle || definition?.transition.label || transition;
  if (!permise && motif) {
    return (
      // Un bouton désactivé ne reçoit ni survol ni focus : l'infobulle s'accroche à son enveloppe,
      // atteignable au clavier.
      <Tooltip title={motif.message}>
        <span className="df-transition-indisponible" tabIndex={0}>
          <Button {...apparence} disabled aria-description={motif.message} data-motif={motif.code} data-regle={motif.rule}>{contenu ?? nom}</Button>
        </span>
      </Tooltip>
    );
  }
  const executer = async (valeurs?: Valeurs): Promise<boolean> => {
    if (!(await finPermise())) return false;
    if (enCreation) {
      // Création suivie de la transition, dans la même transaction : rien n'est créé au moindre refus.
      const cree = await f.enregistrer({ transition, exiges: valeurs, dejaValide: assistant !== null });
      if (!cree) return false;
      message.success(texteDIssue({ nom, transition: definition?.transition, apres: cree }));
      if (!cree._allowed) retourALaListe();
      else apresCreation(cree);
      return true;
    }
    const resultat = await f.declencher(transition, valeurs);
    if (!resultat) return false;
    const pour = enr?._approval ? titreDe(enr._approval, session.login)?.pour : null;
    message.success(texteDIssue({ nom, transition: definition?.transition, avant: enr, apres: resultat, pour }));
    // L'enregistrement a quitté la liste de l'écran, ou n'est plus visible : on revient à la liste.
    // En vue partagée, la liste ouvre d'elle-même la ligne suivante.
    const suivra = ecran.panneau?.traitee?.() ?? false;
    if (!suivra && (!resultat._allowed || ecran.selection)) retourALaListe();
    return true;
  };
  const cliquer = () => {
    if (exiges.length) setFenetre(true);
    else if (terminale || apparence.danger) {
      modal.confirm({
        title: `${nom} ?`,
        content: terminale ? 'Cette action est définitive.' : undefined,
        okText: nom,
        cancelText: 'Ne rien faire',
        okButtonProps: { danger: true },
        onOk: () => executer().then(() => finie?.()),
        onCancel: () => finie?.(),
      });
    } else void executer().then(() => finie?.());
  };
  cliquerDOffice.current = cliquer;
  return (
    <>
      {finie ? null : <Button {...apparence} {...enAttente(f.occupation === transition, apparence.icon)} disabled={apparence.disabled && f.occupation !== transition} onClick={cliquer}>{contenu ?? nom}</Button>}
      {fenetre ? <FenetreDeTransition titre={nom} exiges={exiges} danger={apparence.danger} executer={executer} fermer={() => { setFenetre(false); finie?.(); }} /> : null}
    </>
  );
}

interface ProprietesDeFenetre {
  titre: string;
  exiges: string[];
  danger: boolean;
  executer(valeurs: Valeurs): Promise<boolean>;
  fermer(): void;
}

/** Une transition exige des attributs : ils sont demandés ici, puis envoyés avec elle. */
function FenetreDeTransition({ titre, exiges, danger, executer, fermer }: ProprietesDeFenetre) {
  const { formulaire: f } = useEcran();
  const [valeurs, setValeurs] = useState<Valeurs>(() => Object.fromEntries(exiges.map((nom) => [nom, f?.valeurs[nom] ?? null])));
  const [manquants, setManquants] = useState<string[]>([]);
  const [envoi, setEnvoi] = useState(false);
  if (!f) return null;

  // Erreurs que la fenêtre ne peut pas montrer sur ses champs : alertes générales et champs du formulaire.
  // Elles s'affichent en tête ; celles des champs restent aussi sur le formulaire, à corriger fenêtre fermée.
  const dansLaFenetre = (chemin: string) => exiges.some((nom) => chemin === nom || chemin.startsWith(`${nom}.`));
  const horsFenetre = Object.entries(f.erreurs).filter(([chemin]) => !dansLaFenetre(chemin));
  const enTete = [
    ...f.alertes,
    ...horsFenetre.flatMap(([chemin, messages]) => {
      const libelle = f.definition.members[chemin.split('.')[0] ?? '']?.label ?? chemin;
      return messages.map((m) => (m.includes(libelle) ? m : `${libelle} : ${m}`));
    }),
  ];

  const valider = async () => {
    const vides = exiges.filter((nom) => estVide(typeof valeurs[nom] === 'string' ? (valeurs[nom] as string).trim() : valeurs[nom]));
    setManquants(vides);
    if (vides.length) return;
    setEnvoi(true);
    const fait = await executer(valeurs);
    setEnvoi(false);
    if (fait) fermer();
  };

  return (
    <Modal
      open
      title={titre}
      okText={titre}
      cancelText="Ne rien faire"
      // Pas de `loading` d'Ant Design : il peut rester bloqué après la réponse (voir enAttente).
      okButtonProps={{ danger, ...enAttente(envoi, undefined) }}
      onOk={() => void valider()}
      onCancel={fermer}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <Form layout="vertical" component="div">
        {enTete.length ? (
          <Alert
            className="df-alerte-de-tete"
            type="error"
            showIcon
            title={enTete.join(' ')}
            action={horsFenetre.length ? <Button size="small" onClick={fermer}>Fermer et corriger</Button> : undefined}
          />
        ) : null}
        {exiges.map((nom, rang) => {
          const membre = f.definition.members[nom];
          if (!membre) return null;
          const erreurs = manquants.includes(nom) ? [`« ${membre.label} » est obligatoire`] : f.erreurs[nom] ?? [];
          const id = `df-transition-${nom}`;
          return (
            <Form.Item key={nom} label={membre.label} htmlFor={id} required validateStatus={erreurs.length ? 'error' : undefined} help={erreurs.length ? erreurs.join(' ') : undefined}>
              <Saisie
                id={id}
                membre={{ ...membre, access: 'write' }}
                entite={f.entite}
                valeur={valeurs[nom]}
                onChange={(v) => { setValeurs((avant) => ({ ...avant, [nom]: v })); setManquants((avant) => avant.filter((x) => x !== nom)); }}
                invalide={erreurs.length > 0}
                obligatoire
                lignes={rang === 0 ? 3 : undefined}
              />
            </Form.Item>
          );
        })}
      </Form>
    </Modal>
  );
}
