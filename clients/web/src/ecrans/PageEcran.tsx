// Page d'un écran du modèle : liste, tableau de bord, formulaire (création ou enregistrement),
// maître-détail. L'adresse dit l'écran et, s'il y a lieu, l'enregistrement.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { Alert, App, Form, Skeleton } from 'antd';
import type { Ecran as DefinitionDEcran, MetaApplication, Reference, Valeurs } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { membresDeFormulaire } from '../modele/champs';
import { phraseDeLaMarque } from '../modele/reprise';
import { estFormulaire, membresLies, reglesDAffichage } from '../modele/modele';
import { versEcriture } from '../modele/valeurs';
import { cles, saisieEnCours, useDiffere } from '../outils';
// Le registre des composants (../rendu) s'enregistre avec cette page, chargée à la demande.
import { Contenu } from '../rendu';
import { ContexteEcran, type ContexteDEcran, type ListeExportable } from '../rendu/contexte';
import { normaliserContenu, normaliserEcran, type Noeud } from '../rendu/noeuds';
import { PanneauDApprobation } from './Approbation';
import { PanneauDHistorique } from './Historique';
import { MenuDesDocuments } from './Documents';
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

/** Conditions d'affichage (when) : demandées au serveur, en un appel groupé et temporisé. */
function useConditions(ref: Reference, contenu: Noeud[], f: Formulaire | null): Record<string, boolean> | null {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const regles = useMemo(() => reglesDAffichage(contenu), [contenu]);
  const corps = useMemo(() => corpsDesConditions(meta, f), [f, meta]);
  const differe = useDiffere(JSON.stringify(corps), 350);
  const { data } = useQuery({
    queryKey: cles.conditions(cle, ref, differe),
    queryFn: ({ signal }) => api.conditions(ref, JSON.parse(differe) as Valeurs, signal),
    // Rien à demander pour un enregistrement illisible (introuvable, refusé) : la page d'erreur s'affiche.
    enabled: regles.length > 0 && !(f?.chargement ?? false) && !f?.erreur,
    placeholderData: keepPreviousData,
    retry: false,
  });
  return regles.length === 0 ? {} : data ?? null;
}

/** Garde contre la perte d'une saisie non enregistrée : changement de page, fermeture de l'onglet. */
function useGarde(actif: boolean): { passer(action: () => void): void } {
  const { modal } = App.useApp();
  const etat = useRef({ actif, passe: false });
  etat.current.actif = actif;
  const bloqueur = useBlocker(useCallback(({ currentLocation, nextLocation }: { currentLocation: { pathname: string }; nextLocation: { pathname: string } }) => (
    etat.current.actif && !etat.current.passe && currentLocation.pathname !== nextLocation.pathname
  ), []));

  useEffect(() => {
    if (bloqueur.state !== 'blocked') return;
    modal.confirm({
      title: 'Quitter sans enregistrer ?',
      content: 'Votre saisie n\'est pas enregistrée : elle sera perdue si vous quittez cette page.',
      okText: 'Quitter sans enregistrer',
      cancelText: 'Rester sur la page',
      okButtonProps: { danger: true },
      onOk: () => bloqueur.proceed(),
      onCancel: () => bloqueur.reset(),
    });
  }, [bloqueur, modal]);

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
    passer(action: () => void) {
      etat.current.passe = true;
      action();
      window.setTimeout(() => { etat.current.passe = false; }, 0);
    },
  }), []);
}

interface ProprietesDEcran {
  refEcran: Reference;
  ecran: DefinitionDEcran;
  id: string | null;
  creation: boolean;
}

function Ecran({ refEcran, ecran, id, creation }: ProprietesDEcran) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const naviguer = useNavigate();
  const entite = ecran.entity ?? null;
  const fiche = estFormulaire(ecran);
  const maitreDetail = ecran.template === 'masterDetail';
  // Écran de liste ouvert sur un enregistrement : formulaire généré pour l'entité de la liste.
  const genere = entite !== null && !fiche && !maitreDetail && (creation || id !== null);
  const avecFormulaire = entite !== null && (fiche || maitreDetail || genere);
  const enCreation = creation || (fiche && id === null);

  const contenu = useMemo(() => (genere && entite ? formulaireGenere(meta, entite) : normaliserEcran(ecran.content)), [ecran.content, entite, genere, meta]);
  const affiches = useMemo(() => membresLies(contenu), [contenu]);
  const formulaire = useFormulaire(avecFormulaire && entite ? { entite, id, creation: enCreation, affiches } : null);
  const conditions = useConditions(refEcran, contenu, formulaire);
  const garde = useGarde(formulaire?.modifie ?? false);

  const listePrincipale = useRef<ListeExportable | null>(null);
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(new Set());

  const aller = useCallback((adresse: string, options?: { remplacer?: boolean }) => {
    garde.passer(() => { void naviguer(adresse, { replace: options?.remplacer }); });
  }, [garde, naviguer]);
  const choisir = useCallback((nouvel: string | null) => {
    void naviguer(nouvel ? adresses.enregistrement(refEcran, nouvel) : adresses.ecran(refEcran), { replace: true });
  }, [naviguer, refEcran]);

  const contexte = useMemo<ContexteDEcran>(() => ({
    ref: refEcran,
    ecran,
    entite,
    contenu,
    formulaire,
    conditions,
    selection: maitreDetail ? { id: enCreation ? null : id, choisir } : null,
    listePrincipale,
    ouverts,
    ouvrir: (cible) => setOuverts((avant) => new Set(avant).add(cible)),
    fermer: (cible) => setOuverts((avant) => { const apres = new Set(avant); apres.delete(cible); return apres; }),
    aller,
  }), [aller, choisir, conditions, contenu, ecran, enCreation, entite, formulaire, id, maitreDetail, ouverts, refEcran]);

  const nomDeLApplication = meta.app.label ?? meta.app.name;
  const designation = formulaire?.enregistrement?._display;
  // Un assistant écrit lui-même le titre de la page : il y met l'étape affichée.
  const assistant = ecran.template === 'wizard';
  useEffect(() => {
    if (!assistant) document.title = `${designation ? `${designation} — ` : ''}${ecran.title} — ${nomDeLApplication}`;
  }, [assistant, designation, ecran.title, nomDeLApplication]);

  if (formulaire?.erreur) {
    // Maître-détail : la ligne choisie n'existe plus ; on revient à la liste seule.
    if (maitreDetail && id !== null) return <LigneDisparue revenir={() => choisir(null)} />;
    return <PageDErreur sorte={sorteDe(formulaire.erreur)} detail={formulaire.erreur.detail} reessayer={formulaire.erreur.status === 0 ? () => void formulaire.recharger() : undefined} />;
  }
  if (formulaire?.chargement && !maitreDetail) return <div className="df-ecran" aria-busy="true"><Skeleton active paragraph={{ rows: 8 }} /></div>;

  const audit = formulaire?.enregistrement?._audit;
  // Marque d'une reprise de données : d'où vient l'enregistrement (lue avec lui, jamais dans les listes).
  const marque = formulaire?.enregistrement?._import ?? null;
  const approbation = formulaire?.enregistrement?._approval ?? null;
  // Historique des actes du cycle de vie, sous le circuit, pour un enregistrement d'une entité qui en a un.
  const enregistre = formulaire?.enregistrement ?? null;
  const historique = enregistre && entite && meta.entities[entite]?.workflows?.length ? enregistre : null;
  // Le titre de l'écran d'abord, puis ce que la plateforme ajoute (erreurs, circuit), puis le reste.
  const fin = contenu.findIndex((n) => n.type === 'composant' && n.nom === 'heading') + 1;
  return (
    <ContexteEcran.Provider value={contexte}>
      <Form
        layout="vertical"
        component="div"
        className={`df-ecran df-ecran-${ecran.template}`}
        data-ecran={refEcran}
        data-enregistrement={formulaire?.enregistrement?.id}
        aria-busy={formulaire ? formulaire.chargement || formulaire.occupation !== null : undefined}
      >
        <Contenu noeuds={contenu.slice(0, fin)} bloc />
        {formulaire?.alertes.length ? (
          <Alert
            className="df-alerte-de-tete"
            type="error"
            showIcon
            role="alert"
            title={formulaire.alertes.length === 1 ? formulaire.alertes[0] : "L'enregistrement est refusé"}
            description={formulaire.alertes.length > 1 ? <ul>{formulaire.alertes.map((a, i) => <li key={i}>{a}</li>)}</ul> : undefined}
          />
        ) : null}
        {approbation ? <PanneauDApprobation approbation={approbation} /> : null}
        {enregistre && entite && enregistre._allowed?.documents?.length ? <MenuDesDocuments meta={meta} entite={entite} enregistrement={enregistre} /> : null}
        {historique && entite ? <PanneauDHistorique entite={entite} id={historique.id} version={historique._version} /> : null}
        <Contenu noeuds={contenu.slice(fin)} bloc />
        {marque && (fiche || genere) ? (
          <p className="df-marque-reprise" data-import={marque.import} data-issue={marque.outcome}>{phraseDeLaMarque(marque, region.fuseau)}.</p>
        ) : null}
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

function LigneDisparue({ revenir }: { revenir: () => void }) {
  useEffect(() => { revenir(); }, [revenir]);
  return null;
}
