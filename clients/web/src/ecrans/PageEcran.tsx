// Page d'un écran du modèle : liste, tableau de bord, formulaire (création ou enregistrement),
// maître-détail. L'adresse dit l'écran et, s'il y a lieu, l'enregistrement.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router';
import { App, Form, Skeleton } from 'antd';
import { LeftOutlined } from '@ant-design/icons';
import type { Ecran as DefinitionDEcran, MetaApplication, Reference, Valeurs } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { membresDeFormulaire } from '../modele/champs';
import { dossiersRecents } from '../modele/dossiersRecents';
import { ecranDeFicheDe, estFormulaire, membresLies, reglesDAffichage, tableauPrincipal } from '../modele/modele';
import { versEcriture } from '../modele/valeurs';
import { cles, saisieEnCours, traitementEnCours, useDiffere } from '../outils';
import { QUITTER_LE_TRAITEMENT } from '../rendu/GardeDuTraitement';
// Le registre des composants (../rendu) s'enregistre avec cette page, chargée à la demande.
import { Contenu } from '../rendu';
import { BoutonDeTransition } from '../rendu/Bouton';
import { ChoixDuConteneur } from '../rendu/Conteneurs';
import { ContexteEcran, useEcran, type ContexteDEcran, type FicheEnPanneau, type TableauExportable } from '../rendu/contexte';
import { avecFicheOuverte, PARAMETRE_OUVERT, useRetourALaListe } from '../rendu/etatDeListe';
import { normaliserContenu, normaliserEcran, parcourir, texte, type Composant, type Noeud } from '../rendu/noeuds';
import { affichage, type Conteneur } from '../theme/affichage';
import { useMedia } from '../theme/apparence';
import { BandeauDeDecision, decisionsSansBouton, PanneauDApprobation } from './Approbation';
import { PanneauDeSuivi, PanneauDHistorique } from './Historique';
import { MentionDeReprise } from './MentionDeReprise';
import { MenuDesDocuments } from './Documents';
import { sansRepetition } from './EnTete';
import { useEcranDeLEnquete } from '../essai/pourquoi';
import { ResumeDesErreurs } from './ResumeDesErreurs';
import { PageDErreur, sorteDe } from './Erreurs';
import { useFormulaire, type Formulaire } from './formulaire';

export function PageEcran({ creation = false }: { creation?: boolean }) {
  const { module = '', ecran: nom = '', id } = useParams();
  const { meta } = useApplication();
  const ref = `${module}:${nom}`;
  const definition = meta.screens[ref];
  if (!definition) return <PageDErreur sorte="introuvable" detail="Cet écran n'existe pas, ou votre profil n'y donne pas accès." />;
  return <Ecran key={ref} refEcran={ref} ecran={definition} id={id ?? null} creation={creation} />;
}

/** Formulaire généré pour une entité sans écran de saisie (liste de référence) : tous ses attributs. */
export function formulaireGenere(meta: MetaApplication, entite: Reference): Noeud[] {
  const definition = meta.entities[entite];
  return normaliserContenu([
    { heading: { title: definition?.label.singular ?? 'Enregistrement' } },
    { card: { content: membresDeFormulaire(meta, entite).map((nom) => ({ field: { bind: nom } })) } },
    {
      row: {
        align: 'end',
        content: [
          { button: { ghost: true, content: 'Supprimer', operation: 'delete' } },
          { button: { content: 'Revenir à la liste', operation: 'cancel' } },
          { button: { primary: true, content: 'Enregistrer', operation: 'save' } },
        ],
      },
    },
  ]);
}

/**
 * Valeurs en cours de saisie, telles que le serveur les attend pour évaluer les conditions d'affichage :
 * les lignes d'une composition comprises (elles remplacent celles de l'enregistrement, et les calculés
 * comme un total sont évalués sur elles).
 */
export function corpsDesConditions(meta: MetaApplication, f: Pick<Formulaire, 'id' | 'definition' | 'valeurs'> | null): Valeurs {
  if (!f) return {};
  const corps: Valeurs = {};
  if (f.id) corps.id = f.id;
  for (const m of Object.values(f.definition.members)) {
    if (m.computed || (m.kind === 'relation' && m.relation === 'oneToMany' && !m.composition)) continue;
    if (!Object.hasOwn(f.valeurs, m.name)) continue;
    corps[m.name] = versEcriture(meta, m, f.valeurs[m.name]);
  }
  return corps;
}

const SANS_CALCUL: Valeurs = {};
const SANS_CONDITION: Record<string, boolean> = {};
/**
 * Ce que le serveur évalue sur la saisie, en un appel groupé et temporisé : les conditions d'affichage (when), et les
 * membres calculés que l'écran montre, pour que la personne lise un montant avant d'enregistrer, pas après.
 */
function useSaisieEvaluee(ref: Reference, contenu: Noeud[], montres: ReadonlySet<string>, f: Formulaire | null): { conditions: Record<string, boolean> | null; calcules: Valeurs } {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const regles = useMemo(() => reglesDAffichage(contenu), [contenu]);
  const aCalculer = Boolean(f?.modifie) && Object.values(f?.definition.members ?? {}).some((m) => m.computed && montres.has(m.name));
  const corps = useMemo(() => corpsDesConditions(meta, f), [f, meta]);
  const differe = useDiffere(JSON.stringify(corps), 350);
  const { data } = useQuery({
    queryKey: cles.conditions(cle, ref, differe),
    queryFn: ({ signal }) => api.conditions(ref, JSON.parse(differe) as Valeurs, signal),
    // Rien à demander pour un enregistrement illisible (introuvable, refusé) : la page d'erreur s'affiche.
    enabled: (regles.length > 0 || aCalculer) && !(f?.chargement ?? false) && !f?.erreur && f?.occupation !== 'delete',
    placeholderData: keepPreviousData,
    retry: false,
  });
  return { conditions: regles.length === 0 ? SANS_CONDITION : data?.conditions ?? null, calcules: aCalculer ? data?.computed ?? SANS_CALCUL : SANS_CALCUL };
}

interface Lieu { pathname: string; search: string }
const ficheOuverte = (lieu: Lieu): string | null => new URLSearchParams(lieu.search).get(PARAMETRE_OUVERT);

/**
 * Retient une navigation qui perdrait la saisie. Monté seulement par un écran qui porte un formulaire : le
 * routeur n'admet qu'une garde à la fois, et la fiche en panneau vit à côté de sa liste.
 */
function Garde({ etat, panneau, memeFiche, emporter }: { etat: { current: { actif: boolean; passe: boolean } }; panneau: boolean; memeFiche(suivant: Lieu): boolean; emporter(): void }) {
  const { modal } = App.useApp();
  const bloqueur = useBlocker(useCallback(({ currentLocation, nextLocation }: { currentLocation: Lieu; nextLocation: Lieu }) => {
    if (traitementEnCours.existe() && currentLocation.pathname !== nextLocation.pathname) return true;
    if (!etat.current.actif || etat.current.passe) return false;
    if (currentLocation.pathname === nextLocation.pathname && !(panneau && ficheOuverte(currentLocation) !== ficheOuverte(nextLocation))) return false;
    // La même fiche dans un autre conteneur : la saisie la suit.
    if (!memeFiche(nextLocation)) return true;
    emporter();
    return false;
  }, [emporter, etat, memeFiche, panneau]));

  useEffect(() => {
    if (bloqueur.state !== 'blocked') return;
    if (traitementEnCours.existe()) {
      modal.confirm({ ...QUITTER_LE_TRAITEMENT, onOk: () => bloqueur.proceed(), onCancel: () => bloqueur.reset() });
      return;
    }
    modal.confirm({
      title: 'Quitter sans enregistrer ?',
      content: `Votre saisie n'est pas enregistrée : elle sera perdue si vous quittez cette ${panneau ? 'fiche' : 'page'}.`,
      okText: 'Quitter sans enregistrer',
      cancelText: panneau ? 'Rester sur la fiche' : 'Rester sur la page',
      okButtonProps: { danger: true },
      onOk: () => bloqueur.proceed(),
      onCancel: () => bloqueur.reset(),
    });
  }, [bloqueur, modal, panneau]);
  return null;
}

/** Garde contre la perte d'une saisie non enregistrée : fermeture de l'onglet ici, changement de page par <Garde />. */
function useGarde(actif: boolean): { etat: { current: { actif: boolean; passe: boolean } }; passer(action: () => void): void } {
  const etat = useRef({ actif, passe: false });
  etat.current.actif = actif;

  useEffect(() => {
    if (!actif) return undefined;
    const liberer = saisieEnCours.commencer();
    const avertir = (evenement: BeforeUnloadEvent) => { evenement.preventDefault(); };
    window.addEventListener('beforeunload', avertir);
    return () => {
      liberer();
      window.removeEventListener('beforeunload', avertir);
    };
  }, [actif]);

  return useMemo(() => ({
    etat,
    passer(action: () => void) {
      etat.current.passe = true;
      action();
      window.setTimeout(() => { etat.current.passe = false; }, 0);
    },
  }), []);
}

/**
 * Écran maître-détail sans ligne choisie : la partie qui montre l'enregistrement laisse place à une invite,
 * au lieu d'une fiche pleine de tirets. Le tableau garde son nœud, donc sa page, son tri et ses filtres.
 */
export function sansSelection(contenu: Noeud[], tableau: Composant | null): Noeud[] {
  if (!tableau) return contenu;
  const porte = (n: Noeud): boolean => n === tableau || (n.type === 'composant' && [...n.contenu, ...Object.values(n.slots).flat()].some(porte));
  const deLaFiche = (n: Noeud): boolean => n.type === 'composant' && (membresLies([n]).size > 0 || texte(n, 'transition') !== undefined || ['save', 'delete', 'cancel'].includes(texte(n, 'operation') ?? '')
    || [...n.contenu, ...Object.values(n.slots).flat()].some(deLaFiche));
  let invite = false;
  const remplacer = (noeuds: Noeud[]): Noeud[] => noeuds.map((n) => {
    if (n === tableau || n.type !== 'composant') return n;
    if (porte(n)) return { ...n, contenu: remplacer(n.contenu), slots: Object.fromEntries(Object.entries(n.slots).map(([k, v]) => [k, remplacer(v)])) };
    if (n.nom === 'heading' || !deLaFiche(n)) return n;
    if (invite) return { type: 'texte', html: '' };
    invite = true;
    return normaliserContenu([{ empty: { title: 'Aucun élément choisi', content: 'Choisissez une ligne de la liste : sa fiche s\'affichera ici.' } }])[0]!;
  });
  return remplacer(contenu);
}

/** Colonnes d'un maître-détail à montrer en vue partagée : deux colonnes, dont une seule porte le tableau. */
export function colonnesAPartager(contenu: Noeud[], tableau: Composant | null): { colonnes: Composant; fiche: 0 | 1 } | null {
  if (!tableau) return null;
  const porte = (n: Noeud): boolean => n === tableau || (n.type === 'composant' && [...n.contenu, ...Object.values(n.slots).flat()].some(porte));
  const colonnes = contenu.find((n): n is Composant => n.type === 'composant' && n.nom === 'columns' && n.contenu.length === 2 && porte(n));
  if (!colonnes) return null;
  return { colonnes, fiche: porte(colonnes.contenu[0]!) ? 1 : 0 };
}

interface ProprietesDEcran {
  refEcran: Reference;
  ecran: DefinitionDEcran;
  id: string | null;
  creation: boolean;
  /** Fiche ouverte à côté de sa liste. */
  panneau?: Pick<FicheEnPanneau, 'fermer' | 'traitee'>;
}

export function Ecran({ refEcran, ecran, id, creation, panneau }: ProprietesDEcran) {
  const { meta, session } = useApplication();
  const { region } = useSocle();
  const naviguer = useNavigate();
  const lieu = useLocation();
  const entite = ecran.entity ?? null;
  const fiche = estFormulaire(ecran);
  const maitreDetail = ecran.template === 'masterDetail';
  // Écran de liste ouvert sur un enregistrement : formulaire généré pour l'entité de la liste.
  const genere = entite !== null && !fiche && !maitreDetail && (creation || id !== null);
  const avecFormulaire = entite !== null && (fiche || maitreDetail || genere);
  const enCreation = creation || (fiche && id === null);

  const contenu = useMemo(() => (genere && entite ? formulaireGenere(meta, entite) : normaliserEcran(ecran.content)), [ecran.content, entite, genere, meta]);
  const affiches = useMemo(() => membresLies(contenu), [contenu]);
  const saisie = useFormulaire(avecFormulaire && entite ? { ecran: refEcran, entite, id, creation: enCreation, affiches } : null);
  const montres = useMemo(() => new Set([...affiches, ...(ecran.header?.values ?? [])]), [affiches, ecran.header]);
  const { conditions, calcules } = useSaisieEvaluee(refEcran, contenu, montres, saisie);
  // Les calculs de la saisie en cours se lisent à la place de ceux du dernier enregistrement ; rien d'autre ne change.
  const formulaire = useMemo(() => (saisie && calcules !== SANS_CALCUL
    ? { ...saisie, valeurs: { ...saisie.valeurs, ...calcules }, enregistrement: saisie.enregistrement && { ...saisie.enregistrement, ...calcules } } : saisie), [calcules, saisie]);
  const garde = useGarde(formulaire?.modifie ?? false);
  useEcranDeLEnquete(refEcran, formulaire?.enregistrement?.id ?? null, formulaire?.valeurs);
  // Ce que l'en-tête de la fiche montre ne se répète pas dessous.
  const lu = formulaire?.enregistrement ?? null;
  const allege = useMemo(() => sansRepetition(contenu, meta, entite, ecran.header, lu), [contenu, ecran.header, entite, lu, meta]);

  // Dossier ouvert : la fenêtre « Aller à » le proposera. À côté d'une liste, c'est l'écran de l'adresse qui y ramène.
  const { module, ecran: nom } = useParams();
  const deLAdresse = `${module}:${nom}`;
  const titreLu = lu?._display;
  const etatLu = entite ? Object.values(meta.entities[entite]?.members ?? {}).find((m) => m.state)?.name : undefined;
  const codeLu = etatLu ? lu?.[etatLu] : undefined;
  const aCote = panneau !== undefined;
  useEffect(() => {
    if (!entite || id === null || !titreLu) return;
    dossiersRecents.retenir({ entite, id, titre: titreLu, ecran: deLAdresse, aCote, etat: etatLu && typeof codeLu === 'string' && codeLu ? { attribut: etatLu, code: codeLu } : null });
  }, [aCote, codeLu, deLAdresse, entite, etatLu, id, titreLu]);
  // Il n'existe plus, ou n'est plus lisible.
  const perdu = formulaire?.erreur?.status === 404 || formulaire?.erreur?.status === 403;
  useEffect(() => { if (perdu && entite && id !== null) dossiersRecents.oublier(entite, id); }, [entite, id, perdu]);

  // Cette fiche, ailleurs : sa pleine page, ou une liste qui l'ouvre dans ce même écran.
  const memeFiche = useCallback((suivant: Lieu): boolean => {
    if (id === null || maitreDetail) return false;
    if (suivant.pathname === adresses.enregistrement(refEcran, id)) return true;
    return ficheOuverte(suivant) === id && Object.keys(meta.screens).some((ref) => suivant.pathname === adresses.ecran(ref) && ecranDeFicheDe(meta, ref) === refEcran);
  }, [id, maitreDetail, meta, refEcran]);

  const [exportables] = useState(() => new Map<Composant, TableauExportable>());
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(new Set());

  const aller = useCallback((adresse: string, options?: { remplacer?: boolean; etat?: unknown }) => {
    garde.passer(() => { void naviguer(adresse, { replace: options?.remplacer, state: options?.etat }); });
  }, [garde, naviguer]);
  const choisir = useCallback((nouvel: string | null) => {
    // La liste du maître-détail garde sa page, son tri et ses filtres quand on change de ligne.
    void naviguer({ pathname: nouvel ? adresses.enregistrement(refEcran, nouvel) : adresses.ecran(refEcran), search: lieu.search }, { replace: true, state: lieu.state });
  }, [lieu.search, lieu.state, naviguer, refEcran]);
  const assezLarge = useMedia('(min-width: 1280px)');
  const [compte, setCompte] = useState<number | null>(null);
  const fermerLePanneau = panneau?.fermer;
  const traitee = panneau?.traitee;
  const enPanneau = useMemo(() => (fermerLePanneau ? { quitter: () => garde.passer(fermerLePanneau), fermer: fermerLePanneau, traitee } : null), [fermerLePanneau, garde, traitee]);

  const dessinerFiche = useCallback((f: FicheEnPanneau) => {
    const cible = meta.screens[f.ecran];
    return cible ? <Ecran key={`${f.ecran}|${f.id}`} refEcran={f.ecran} ecran={cible} id={f.id} creation={false} panneau={f} /> : null;
  }, [meta.screens]);
  const contexte = useMemo<ContexteDEcran>(() => ({
    ref: refEcran,
    ecran,
    entite,
    contenu,
    formulaire,
    conditions,
    selection: maitreDetail ? { id: enCreation ? null : id, choisir } : null,
    exportables,
    compte,
    compter: setCompte,
    panneau: enPanneau,
    dessinerFiche: panneau ? undefined : dessinerFiche,
    ouverts,
    ouvrir: (cible) => setOuverts((avant) => new Set(avant).add(cible)),
    fermer: (cible) => setOuverts((avant) => { const apres = new Set(avant); apres.delete(cible); return apres; }),
    aller,
  }), [aller, choisir, compte, conditions, contenu, dessinerFiche, ecran, enCreation, enPanneau, entite, exportables, formulaire, id, maitreDetail, ouverts, panneau, refEcran]);

  const nomDeLApplication = meta.app.label ?? meta.app.name;
  const designation = formulaire?.enregistrement?._display;
  // Un assistant écrit lui-même le titre de la page : il y met l'étape affichée.
  const assistant = ecran.template === 'wizard';
  useEffect(() => {
    if (!assistant && !fermerLePanneau) document.title = `${designation ? `${designation} — ` : ''}${ecran.title} — ${nomDeLApplication}`;
  }, [assistant, designation, ecran.title, fermerLePanneau, nomDeLApplication]);

  if (formulaire?.erreur) {
    // Maître-détail : la ligne choisie n'existe plus ; on revient à la liste seule.
    if (maitreDetail && id !== null) return <LigneDisparue revenir={() => choisir(null)} />;
    return <PageDErreur sorte={sorteDe(formulaire.erreur)} detail={formulaire.erreur.detail} reessayer={formulaire.erreur.status === 0 ? () => void formulaire.recharger() : undefined} />;
  }
  if (formulaire?.chargement && !maitreDetail) return <div className="df-ecran" aria-busy="true"><Skeleton active paragraph={{ rows: 8 }} /></div>;

  const tableau = maitreDetail && entite ? tableauPrincipal(ecran, entite, contenu) : null;
  const affiche = maitreDetail && id === null && !enCreation ? sansSelection(contenu, tableau) : allege;
  const audit = formulaire?.enregistrement?._audit;
  const approbation = formulaire?.enregistrement?._approval ?? null;
  // Historique des actes du cycle de vie, sous le circuit, pour un enregistrement d'une entité qui en a un.
  const enregistre = formulaire?.enregistrement ?? null;
  const historique = enregistre && entite && meta.entities[entite]?.workflows?.length ? enregistre : null;
  // Modifications : seulement si un rôle de la personne les lit ; l'historique passe alors en onglet, à côté d'elles.
  const suivi = enregistre && entite && meta.entities[entite]?.changes ? enregistre : null;
  // Le titre de l'écran d'abord, puis ce que la plateforme ajoute (erreurs, circuit), puis le reste.
  const fin = affiche.findIndex((n) => n.type === 'composant' && n.nom === 'heading') + 1;
  // Fiche en pleine page : le circuit et l'historique se lisent à droite, si la place le permet.
  const fichePleine = (fiche || genere) && !assistant;
  const aDroite = fichePleine && !panneau && assezLarge && (approbation !== null || (historique !== null && suivi === null));
  const circuit = approbation ? <PanneauDApprobation approbation={approbation} login={session.login} enColonne={aDroite} /> : null;
  // Des valeurs d'avant et d'après demandent de la largeur : le suivi reste sous la fiche, le circuit à droite.
  const sousLaFiche = suivi && entite ? <PanneauDeSuivi entite={entite} id={suivi.id} version={suivi._version} avecHistorique={historique !== null} replie={!fichePleine} /> : null;
  const journal = sousLaFiche ? null : historique && entite ? <PanneauDHistorique key={aDroite ? 'droite' : 'suite'} entite={entite} id={historique.id} version={historique._version} ouvertDOffice={aDroite} /> : null;
  const placees = new Set<string>();
  parcourir(affiche, (c) => { if (c.nom === 'button' && typeof c.attributs.transition === 'string') placees.add(c.attributs.transition); });
  const decisions = approbation && entite
    ? decisionsSansBouton(approbation, session.login, meta.workflows.filter((w) => w.entity === entite).flatMap((w) => w.transitions), enregistre?._allowed?.transitions ?? [], placees)
    : [];
  const occupe = formulaire !== null && formulaire.occupation !== null;
  const complements = (
    <>
      {formulaire?.enregistrement?._import ? <MentionDeReprise marque={formulaire.enregistrement._import} /> : null}
      {approbation ? <BandeauDeDecision approbation={approbation} login={session.login} actions={decisions.length ? decisions.map((t) => <BoutonDeTransition key={t.id} transition={t.id} apparence={{ type: t.reject ? 'default' : 'primary', danger: t.reject === true, disabled: occupe, icon: undefined, 'data-transition': t.id }} />) : undefined} /> : null}
      {aDroite ? null : circuit}
      {enregistre && entite && enregistre._allowed?.documents?.length ? <MenuDesDocuments meta={meta} entite={entite} enregistrement={enregistre} /> : null}
      {fichePleine ? null : sousLaFiche ?? journal}
    </>
  );
  // En vue partagée, le circuit et l'historique vont avec la fiche, pas au-dessus de la liste.
  const partage = colonnesAPartager(affiche, tableau);
  return (
    <ContexteEcran.Provider value={partage ? { ...contexte, partage: { ...partage, complements } } : contexte}>
      <Form
        layout="vertical"
        component="div"
        className={`df-ecran df-ecran-${ecran.template}${aDroite ? ' df-ecran-large' : ''}`}
        data-ecran={refEcran}
        data-enregistrement={formulaire?.enregistrement?.id}
        aria-busy={formulaire ? formulaire.chargement || formulaire.occupation !== null : undefined}
      >
        {formulaire ? <Garde etat={garde.etat} panneau={panneau !== undefined} memeFiche={memeFiche} emporter={formulaire.emporter} /> : null}
        {(fiche || genere) && !panneau && ecran.template !== 'wizard' ? <RetourALaListe id={enCreation ? null : id} /> : null}
        <Contenu noeuds={affiche.slice(0, fin)} bloc />
        {formulaire ? <ResumeDesErreurs formulaire={formulaire} avecLesChamps={!assistant} /> : null}
        {partage ? null : complements}
        {fichePleine ? (
          <div className={aDroite ? 'df-fiche df-fiche-a-deux' : 'df-fiche'}>
            <div key="corps" className="df-fiche-corps"><Contenu noeuds={affiche.slice(fin)} bloc />{sousLaFiche}</div>
            {aDroite ? <aside key="droite" className="df-fiche-droite" aria-label={journal ? 'Circuit et historique' : 'Circuit'}>{circuit}{journal}</aside> : journal}
          </div>
        ) : <Contenu noeuds={affiche.slice(fin)} bloc />}
        {audit && (fiche || genere) ? (
          <p className="df-audit">
            Créé par {audit.createdBy.label} le {formaterInstant(audit.createdAt, region.fuseau)}
            {audit.updatedAt !== audit.createdAt ? ` · modifié par ${audit.updatedBy.label} le ${formaterInstant(audit.updatedAt, region.fuseau)}` : ''}
          </p>
        ) : null}
      </Form>
    </ContexteEcran.Provider>
  );
}

/** Ramène à la liste telle qu'on l'a quittée : même page, mêmes filtres, même ligne en vue. */
function RetourALaListe({ id }: { id: string | null }) {
  const { meta } = useApplication();
  const { ref } = useEcran();
  const { adresse, etat, titre, liste } = useRetourALaListe();
  const naviguer = useNavigate();
  const large = useMedia('(min-width: 1025px)');
  if (!titre || !liste) return null;
  // La liste ouvre ses lignes dans cet écran : la fiche peut y retourner sans se fermer.
  const choisir = large && id !== null && ecranDeFicheDe(meta, liste) === ref ? (conteneur: Conteneur) => {
    affichage.changerLEcran(liste, { conteneur });
    void naviguer(avecFicheOuverte(adresse, id), { state: etat });
  } : null;
  return (
    <div className="df-tete-de-page">
      <Link className="df-retour" to={adresse} state={etat}><LeftOutlined aria-hidden /> {titre}<span className="df-masque">, retour à la liste</span></Link>
      {choisir ? <ChoixDuConteneur actuel={null} choisir={choisir} /> : null}
    </div>
  );
}

function LigneDisparue({ revenir }: { revenir: () => void }) {
  useEffect(() => { revenir(); }, [revenir]);
  return null;
}
