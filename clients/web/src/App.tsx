// Démarrage du client : métadonnées publiques, session, puis l'application telle que la voit
// l'utilisateur connecté. Le thème, la langue et les formats viennent du serveur.
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { Alert, App as Antd, Button, ConfigProvider, Empty, Skeleton, Spin } from 'antd';
import frFR from 'antd/locale/fr_FR';
import dayjs from 'dayjs';
import 'dayjs/locale/fr';
import { Api } from './api/api';
import { ClientHttp, estErreurApi } from './api/client';
import type { MetaPublique } from './api/types';
import { adresses, ContexteApplication, ContexteSocle, useApplication, useSocle, type Socle } from './contexte';
import { Connexion } from './coquille/Connexion';
import { Coquille, premiereEntree } from './coquille/Coquille';
import { PageDUneNotification, PageNotifications } from './coquille/Notifications';
import { ErreurDeRoute, PageDErreur } from './ecrans/Erreurs';
import { deviseValide } from './formats/nombres';
import { fuseauValide } from './formats/dates';
import { annoncer, ecouterLeStudio, montrer } from './essai/studio';
import { dossiersRecents } from './modele/dossiersRecents';
import type { Regionalisation } from './modele/valeurs';
import { SessionDEssai } from './session/essai';
import { perteDeSession, type FournisseurDeSession } from './session/fournisseur';
import { ressourceDuTheme } from './outils';
import { poserLesDessins } from './rendu/icones';
import { affichage } from './theme/affichage';
import { apparence } from './theme/apparence';
import { useThemeApplique } from './theme/appliquer';
import { ACCENT_PAR_DEFAUT, POLICE } from './theme/jetons';
import { creerGestionnaireOidc, SessionOidc } from './session/oidc';

dayjs.locale('fr');

// Pages chargées à la demande (docs/client-web.md, « Découpage du paquet ») : la page de connexion et la
// coquille n'en paient pas le poids ; le morceau d'une page est téléchargé à la première visite.
const PageEcran = lazy(() => import('./ecrans/PageEcran').then((m) => ({ default: m.PageEcran })));
const PageTaches = lazy(() => import('./coquille/Taches').then((m) => ({ default: m.PageTaches })));
const PageParametres = lazy(() => import('./coquille/Parametres').then((m) => ({ default: m.PageParametres })));
const PageDesSorties = lazy(() => import('./ecrans/Sorties').then((m) => ({ default: m.PageDesSorties })));
const PageRemplacements = lazy(() => import('./coquille/Remplacements').then((m) => ({ default: m.PageRemplacements })));
const PageDesReprises = lazy(() => import('./coquille/Reprise').then((m) => ({ default: m.PageDesReprises })));
const PageDUneReprise = lazy(() => import('./coquille/Reprise').then((m) => ({ default: m.PageDUneReprise })));
const PageDuLot = lazy(() => import('./coquille/Reprise').then((m) => ({ default: m.PageDuLot })));
const differee = (page: ReactNode) => <Suspense fallback={<Skeleton active paragraph={{ rows: 8 }} className="df-attente-de-page" />}>{page}</Suspense>;

/** Langue, fuseau et devise de l'application, avec des replis sûrs. */
export function regionalisation(publique: Pick<MetaPublique, 'locale'>): Regionalisation {
  const { language, timezone, currency } = publique.locale ?? {};
  return {
    langue: language && /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(language) ? language : 'fr',
    fuseau: fuseauValide(timezone) ? timezone : 'UTC',
    devise: deviseValide(currency) ? currency : null,
  };
}

/** Couleur primaire du thème : celle du modèle si elle est écrite en hexadécimal, sinon celle par défaut. */
export function couleurPrimaire(publique: Pick<MetaPublique, 'designSystem'>): string {
  const couleur = publique.designSystem?.primaryColor;
  return couleur && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(couleur) ? couleur : ACCENT_PAR_DEFAUT;
}

/** Nom sous lequel la police du thème est déclarée par @font-face. */
export const FAMILLE_DU_THEME = 'df-police-du-theme';
/** Police du client : celle du thème en tête si le modèle en déclare une, puis Inter, servie par le client, et la pile système. */
export function familleDePolice(publique: Pick<MetaPublique, 'designSystem'>): string {
  return ressourceDuTheme(publique.designSystem?.font) ? `'${FAMILLE_DU_THEME}', ${POLICE}` : POLICE;
}

/** Règle @font-face de la police du thème, ou null sans police déclarée. */
export function regleDePolice(publique: Pick<MetaPublique, 'designSystem'>): string | null {
  const chemin = ressourceDuTheme(publique.designSystem?.font);
  return chemin ? `@font-face { font-family: '${FAMILLE_DU_THEME}'; src: url('${chemin}'); font-display: swap; }` : null;
}

/** Fournisseur de session du mode annoncé par le serveur. */
export function creerFournisseur(publique: MetaPublique): FournisseurDeSession {
  if (publique.auth.mode === 'essai') return new SessionDEssai();
  return new SessionOidc(creerGestionnaireOidc(publique.auth));
}

type Etat =
  | { phase: 'chargement' }
  | { phase: 'panne'; detail: string }
  | { phase: 'pret'; socle: Socle };

async function demarrer(): Promise<Socle> {
  let fournisseur: FournisseurDeSession | null = null;
  const api = new Api(new ClientHttp({
    autorisation: () => fournisseur?.autorisation() ?? null,
    surSessionPerdue: () => {
      if (fournisseur?.estConnecte()) perteDeSession.survenue = true;
      fournisseur?.oublier();
    },
  }));
  const publique = await api.metaPublique();
  fournisseur = creerFournisseur(publique);
  const retour = await fournisseur.demarrer();
  // Retour du fournisseur d'identité : l'adresse demandée avant la connexion reprend sa place.
  if (retour) window.history.replaceState(null, '', retour);
  return { api, fournisseur, publique, region: regionalisation(publique) };
}

export function App() {
  const [memoire] = useState(() => new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 5_000, retry: (essais, erreur) => estErreurApi(erreur) && erreur.status === 0 && essais < 2 } },
  }));
  const [etat, setEtat] = useState<Etat>({ phase: 'chargement' });
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let actif = true;
    setEtat({ phase: 'chargement' });
    demarrer().then(
      (socle) => { if (actif) setEtat({ phase: 'pret', socle }); },
      (e: unknown) => { if (actif) setEtat({ phase: 'panne', detail: estErreurApi(e) ? e.detail : e instanceof Error ? e.message : 'Le serveur ne répond pas.' }); },
    );
    return () => { actif = false; };
  }, [essai]);

  // À côté du modèle, dans le studio : la description se relit sur place ; ce qui est ouvert et saisi reste.
  useEffect(() => {
    if (etat.phase !== 'pret') return undefined;
    const { api, fournisseur, publique } = etat.socle;
    const dire = async () => {
      const personnes = await api.personas().catch(() => ({}));
      annoncer(publique, { personnes: Object.entries(personnes).map(([id, p]) => ({ id, label: p.label })), personne: fournisseur.cle() });
    };
    const taire = fournisseur.abonner(() => void dire());
    const cesser = ecouterLeStudio(publique, async ({ personne, relire, vise }) => {
      if (personne && personne !== fournisseur.cle()) await fournisseur.connecter({ persona: personne });
      if (!relire) { void dire(); return; }
      await memoire.invalidateQueries();
      const a = await api.metaPublique().catch(() => null);
      if (a) setEtat((e) => (e.phase === 'pret' ? { phase: 'pret', socle: { ...e.socle, publique: a, region: regionalisation(a) } } : e));
      if (vise) window.requestAnimationFrame(() => montrer(vise));
    });
    void dire();
    return () => { taire(); cesser(); };
  // Le socle relu garde la même session : on ne se réabonne qu'au démarrage.
  }, [etat.phase, memoire]); // eslint-disable-line react-hooks/exhaustive-deps

  const couleur = etat.phase === 'pret' ? couleurPrimaire(etat.socle.publique) : couleurPrimaire({});
  const police = etat.phase === 'pret' ? familleDePolice(etat.socle.publique) : POLICE;
  const theme = useThemeApplique(couleur, police, etat.phase === 'pret' ? etat.socle.publique.theme : null);

  useEffect(() => {
    if (etat.phase !== 'pret') return;
    document.documentElement.lang = etat.socle.region.langue;
    // Police du thème : déclarée une fois par @font-face, servie par le serveur de l'application.
    const regle = regleDePolice(etat.socle.publique);
    let feuille = document.getElementById('df-police-du-theme') as HTMLStyleElement | null;
    if (regle && !feuille) {
      feuille = document.createElement('style');
      feuille.id = 'df-police-du-theme';
      document.head.appendChild(feuille);
    }
    if (feuille) feuille.textContent = regle ?? '';
  }, [etat]);

  return (
    <ConfigProvider locale={frFR} theme={theme}>
      <Antd className="df-racine" notification={{ placement: 'topRight', top: 100 }} message={{ top: 100 }}>
        <QueryClientProvider client={memoire}>
          {etat.phase === 'chargement' ? <PleinEcran><Spin size="large" description="Chargement de l'application…"><div className="df-attente-zone" /></Spin></PleinEcran> : null}
          {etat.phase === 'panne' ? (
            <PleinEcran>
              <Alert type="error" showIcon title="L'application ne peut pas démarrer" description={etat.detail} action={<Button onClick={() => setEssai((n) => n + 1)}>Réessayer</Button>} />
            </PleinEcran>
          ) : null}
          {etat.phase === 'pret' ? <ContexteSocle.Provider value={etat.socle}><Session /></ContexteSocle.Provider> : null}
        </QueryClientProvider>
      </Antd>
    </ConfigProvider>
  );
}

function PleinEcran({ children }: { children: React.ReactNode }) {
  return <div className="df-plein-ecran">{children}</div>;
}

/** Personne n'est connecté : écran de connexion. Sinon : l'application de l'utilisateur. */
function Session() {
  const { fournisseur, publique } = useSocle();
  const memoire = useQueryClient();
  const cle = useSyncExternalStore(fournisseur.abonner, () => fournisseur.cle());
  // Apparence choisie par cette personne pour cette application (sur la page de connexion : la dernière du poste).
  useLayoutEffect(() => { apparence.pour(publique.name, cle); affichage.pour(publique.name, cle); dossiersRecents.pour(publique.name, cle); }, [cle, publique.name]);
  // Changement d'utilisateur : rien de ce qui a été lu pour le précédent ne doit rester.
  useEffect(() => () => { memoire.removeQueries({ predicate: (q) => q.queryKey[0] !== 'essai' }); }, [cle, memoire]);
  if (cle === null) return <Connexion />;
  return <ApplicationDe key={cle} cle={cle} />;
}

function ApplicationDe({ cle }: { cle: string }) {
  const { api, fournisseur } = useSocle();
  const session = useQuery({ queryKey: [cle, 'meta', 'session'], queryFn: ({ signal }) => api.metaSession(signal), staleTime: Infinity });
  const meta = useQuery({ queryKey: [cle, 'meta', 'app'], queryFn: async ({ signal }) => { const m = await api.metaApplication(signal); poserLesDessins(m.icons); return m; }, staleTime: Infinity });
  const routeur = useMemo(() => createBrowserRouter([
    {
      element: <Coquille />,
      errorElement: <ErreurDeRoute />,
      children: [
        { index: true, element: <Accueil /> },
        { path: 'e/:module/:ecran', element: differee(<PageEcran />) },
        { path: 'e/:module/:ecran/nouveau', element: differee(<PageEcran creation />) },
        { path: 'e/:module/:ecran/:id', element: differee(<PageEcran />) },
        // Suppressions et exports d'une entité suivie : ouverts depuis le menu de sa liste.
        { path: 'sorties/:module/:entite', element: differee(<PageDesSorties />) },
        { path: 'taches', element: differee(<PageTaches />) },
        // Paramètres applicatifs : lisibles par tout utilisateur connecté ; l'entrée de menu suit meta.settings.
        { path: 'parametres', element: differee(<PageParametres />) },
        // Remplacements d'un approbateur absent : ouverts depuis le menu de la personne, si un circuit les admet.
        { path: 'remplacements', element: differee(<PageRemplacements />) },
        // Reprise de données : réservée aux rôles qui citent une reprise ; l'entrée de menu suit session.imports.
        { path: 'reprise', element: differee(<PageDesReprises />) },
        { path: 'reprise/:module/:nom', element: differee(<PageDUneReprise />) },
        { path: 'reprise/:module/:nom/lots/:lot', element: differee(<PageDuLot />) },
        { path: 'notifications', element: <PageNotifications /> },
        // Lien d'un courriel : la notification est marquée lue, puis son enregistrement s'ouvre.
        { path: 'notifications/:id', element: <PageDUneNotification /> },
        { path: '*', element: <PageDErreur sorte="introuvable" /> },
      ],
    },
  ]), []);

  const erreur = session.error ?? meta.error;
  if (erreur) {
    return (
      <PleinEcran>
        <Alert
          type="error"
          showIcon
          title="Votre session n'a pas pu être ouverte"
          description={estErreurApi(erreur) ? erreur.detail : "Une erreur inattendue s'est produite."}
          action={<><Button onClick={() => { void session.refetch(); void meta.refetch(); }}>Réessayer</Button> <Button onClick={() => void fournisseur.deconnecter()}>Changer d'utilisateur</Button></>}
        />
      </PleinEcran>
    );
  }
  if (!session.data || !meta.data) return <PleinEcran><Spin size="large" description="Ouverture de la session…"><div className="df-attente-zone" /></Spin></PleinEcran>;
  return (
    <ContexteApplication.Provider value={{ cle, session: session.data, meta: meta.data }}>
      <RouterProvider router={routeur} />
    </ContexteApplication.Provider>
  );
}

/** Page d'accueil : la première entrée du menu. */
function Accueil() {
  const { meta } = useApplication();
  const premiere = premiereEntree(meta);
  if (premiere) return <Navigate to={adresses.ecran(premiere.screen)} replace />;
  if (meta.settings?.length) return <Navigate to={adresses.parametres} replace />;
  return <Empty className="df-vide-bloc" description="Votre profil ne donne accès à aucun écran de cette application." />;
}
