// Coquille de l'application : menu latéral par groupes (rétractable en icônes), barre du haut avec le fil
// d'Ariane, contenu, emplacement du panneau latéral d'une fiche.
// Tout vient des métadonnées : nom, menu, utilisateur ; rien n'est propre à une application.
import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { Avatar, Badge, Breadcrumb, Button, Dropdown, Layout, Menu, Segmented } from 'antd';
import { CarryOutOutlined, CloudUploadOutlined, LogoutOutlined, MenuFoldOutlined, MenuOutlined, MenuUnfoldOutlined, SettingOutlined, UserSwitchOutlined } from '@ant-design/icons';
import type { EntreeDeMenu, GroupeDeMenu, MetaApplication, MetaSession, Reference } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { cles, initiales, ressourceDuTheme } from '../outils';
import { icone } from '../rendu/icones';
import { normaliserEcran, parcourir } from '../rendu/noeuds';
import { apparence, useApparence, useMedia, type ThemeChoisi } from '../theme/apparence';
import type { Densite } from '../theme/jetons';
import type { EntreeOuvrable } from '../modele/allerA';
import { AllerA } from './AllerA';
import { Cloche } from './Notifications';

// La barre du mode essai n'est téléchargée que par une application à l'essai.
const PanneauPourquoi = lazy(() => import('../essai/PanneauPourquoi').then((m) => ({ default: m.PanneauPourquoi })));
const BarreDEssai = lazy(() => import('../essai/BarreDEssai').then((m) => ({ default: m.BarreDEssai })));

const RAFRAICHISSEMENT = 30_000;

/** Entrée de menu d'un écran : la sienne, à défaut celle de sa fonctionnalité (formulaire ouvert depuis une liste). */
export function entreeDeMenu(meta: MetaApplication, ecran: Reference | null): { groupe: GroupeDeMenu; entree: EntreeDeMenu } | null {
  if (!ecran) return null;
  const fonctionnalite = meta.screens[ecran]?.feature;
  let parFonctionnalite: { groupe: GroupeDeMenu; entree: EntreeDeMenu } | null = null;
  for (const groupe of meta.menu) {
    for (const entree of groupe.items) {
      if (entree.screen === ecran) return { groupe, entree };
      if (!parFonctionnalite && fonctionnalite && entree.feature === fonctionnalite) parFonctionnalite = { groupe, entree };
    }
  }
  return parFonctionnalite;
}

/** Clé de l'entrée « Paramètres » du menu, et groupe qui la porte. */
export const ENTREE_PARAMETRES = 'df-parametres';
const GROUPE_ADMINISTRATION = 'Administration';

/**
 * Groupe « Administration » du menu : l'entrée « Paramètres » n'y figure que si l'utilisateur peut modifier
 * au moins un paramètre applicatif (meta.settings, docs/contrat-api.md) ; la page reste lisible par adresse.
 */
export function avecEntreeParametres(meta: Pick<MetaApplication, 'settings'>): boolean {
  return (meta.settings?.length ?? 0) > 0;
}

/** Clé de l'entrée « Reprise de données » du menu, dans le même groupe « Administration ». */
export const ENTREE_REPRISE = 'df-reprise';

/** L'entrée « Reprise de données » n'apparaît que si la session peut lancer au moins une reprise (session.imports). */
export function avecEntreeReprise(session: Pick<MetaSession, 'imports'>): boolean {
  return session.imports === true;
}

/** Première entrée du menu : la page d'accueil. */
export function premiereEntree(meta: MetaApplication): EntreeDeMenu | null {
  for (const groupe of meta.menu) if (groupe.items[0]) return groupe.items[0];
  return null;
}

function useEcranCourant(): { ref: Reference | null; id: string | null; creation: boolean } {
  const { module, ecran, id } = useParams();
  const { pathname } = useLocation();
  return { ref: module && ecran ? `${module}:${ecran}` : null, id: id ?? null, creation: pathname.endsWith('/nouveau') };
}

/** Page « Suppressions et exports » : la liste d'où l'on vient, qui reste l'entrée courante du menu. */
function useSorties(): { sorties: boolean; depuis: Reference | null } {
  const { meta } = useApplication();
  const { pathname, state } = useLocation();
  const depuis = (state as { depuis?: unknown } | null)?.depuis;
  const sorties = pathname.startsWith('/sorties/');
  return { sorties, depuis: sorties && typeof depuis === 'string' && meta.screens[depuis] ? depuis : null };
}

function FilDAriane() {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const { pathname } = useLocation();
  const { ref, id, creation } = useEcranCourant();
  const { sorties, depuis } = useSorties();
  const ecran = ref ? meta.screens[ref] : undefined;
  const entite = ecran?.entity ?? '';
  // Même clé que la page : la désignation de l'enregistrement est lue une seule fois.
  const { data } = useQuery({
    queryKey: cles.enregistrement(cle, entite, id ?? ''),
    queryFn: ({ signal }) => api.lire(entite, id!, signal),
    enabled: Boolean(ecran && entite && id),
    retry: false,
  });

  const elements: { title: ReactNode; key: string }[] = [];
  if (pathname === adresses.taches) elements.push({ key: 'taches', title: 'Mes tâches' });
  else if (pathname === adresses.notifications || pathname.startsWith(`${adresses.notifications}/`)) elements.push({ key: 'notifications', title: 'Notifications' });
  else if (pathname === adresses.parametres) elements.push({ key: 'parametres', title: 'Paramètres' });
  else if (pathname === adresses.remplacements) elements.push({ key: 'remplacements', title: 'Remplacements' });
  else if (pathname === adresses.reprises) elements.push({ key: 'reprise', title: 'Reprise de données' });
  else if (pathname.startsWith(`${adresses.reprises}/`)) {
    elements.push({ key: 'reprise', title: <Link to={adresses.reprises}>Reprise de données</Link> });
    elements.push({ key: 'reprise-courante', title: pathname.includes('/lots/') ? 'Compte rendu' : 'Reprise' });
  }
  else if (sorties) {
    if (depuis) elements.push({ key: 'liste', title: <Link to={adresses.ecran(depuis)}>{meta.screens[depuis]!.title}</Link> });
    elements.push({ key: 'sorties', title: 'Suppressions et exports' });
  }
  else if (ecran && ref) {
    // Un écran qui dessine son propre fil d'Ariane le garde : il prend cette place (rendu/statiques.tsx).
    let propre = false;
    parcourir(normaliserEcran(ecran.content), (c) => { if (c.nom === 'breadcrumb') propre = true; });
    if (propre) return null;
    const menu = entreeDeMenu(meta, ref);
    const surLEntree = menu?.entree.screen === ref && !id && !creation;
    if (menu) {
      elements.push({ key: 'groupe', title: menu.groupe.group });
      elements.push({ key: 'entree', title: surLEntree ? menu.entree.label : <Link to={adresses.ecran(menu.entree.screen)}>{menu.entree.label}</Link> });
    }
    if (!menu || menu.entree.screen !== ref) {
      if (!id && !creation) elements.push({ key: 'ecran', title: ecran.title });
    }
    if (creation) elements.push({ key: 'nouveau', title: `Nouveau : ${(meta.entities[entite]?.label.singular ?? ecran.title).toLowerCase()}` });
    else if (id) elements.push({ key: 'enregistrement', title: data?._display ?? ecran.title });
  }
  if (elements.length === 0) return null;
  return <Breadcrumb className="df-fil" items={elements} />;
}

/** Réglages d'apparence de la personne : ils ne changent rien pour les autres. */
export function ReglagesDApparence() {
  const { theme, densite } = useApparence();
  return (
    <>
      <div className="df-reglage">
        <span>Thème</span>
        <Segmented<ThemeChoisi> size="small" aria-label="Thème" value={theme} onChange={(v) => apparence.changer({ theme: v })} options={[{ value: 'clair', label: 'Clair' }, { value: 'sombre', label: 'Sombre' }, { value: 'systeme', label: 'Système' }]} />
      </div>
      <ReglageDeDensite densite={densite} />
    </>
  );
}

function ReglageDeDensite({ densite }: { densite: Densite }) {
  return (
    <div className="df-reglage">
      <span>Densité</span>
      <Segmented<Densite> size="small" aria-label="Densité" value={densite} onChange={(v) => apparence.changer({ densite: v })} options={[{ value: 'compacte', label: 'Compacte' }, { value: 'confortable', label: 'Confortable' }]} />
    </div>
  );
}

export function Coquille() {
  const { api, fournisseur, publique } = useSocle();
  const { cle, meta, session } = useApplication();
  const naviguer = useNavigate();
  const { pathname } = useLocation();
  const { ref } = useEcranCourant();
  // Sur un écran étroit, le menu passe par-dessus le contenu et se referme ; ailleurs il se réduit en icônes.
  const etroit = useMedia('(max-width: 991px)');
  const { menuReplie } = useApparence();
  const [menuOuvert, setMenuOuvert] = useState(false);
  const replie = etroit ? !menuOuvert : menuReplie;

  const { depuis } = useSorties();
  const taches = useQuery({ queryKey: cles.nombreDeTaches(cle), queryFn: ({ signal }) => api.nombreDeTaches(signal), refetchInterval: RAFRAICHISSEMENT });
  const courante = pathname === adresses.parametres ? ENTREE_PARAMETRES
    : pathname === adresses.reprises || pathname.startsWith(`${adresses.reprises}/`) ? ENTREE_REPRISE
      : entreeDeMenu(meta, ref ?? depuis)?.entree.id;
  const entrees = useMemo(() => {
    const groupes = meta.menu.map((groupe, i) => ({
      type: 'group' as const,
      key: `groupe-${i}`,
      label: groupe.group,
      children: groupe.items.map((entree) => ({
        key: entree.id,
        icon: icone(entree.icon ?? 'file-text'),
        title: entree.label,
        label: <Link to={adresses.ecran(entree.screen)}>{entree.label}</Link>,
      })),
    }));
    // « Paramètres » et « Reprise de données » rejoignent le groupe « Administration » du modèle s'il en a un, sinon
    // il est créé en dernier.
    const ajouter = (entree: (typeof groupes)[number]['children'][number]) => {
      const administration = groupes.find((g) => g.label.trim().toLowerCase() === GROUPE_ADMINISTRATION.toLowerCase());
      if (administration) administration.children.push(entree);
      else groupes.push({ type: 'group', key: 'groupe-administration', label: GROUPE_ADMINISTRATION, children: [entree] });
    };
    if (avecEntreeParametres(meta)) ajouter({ key: ENTREE_PARAMETRES, icon: <SettingOutlined aria-hidden />, title: 'Paramètres', label: <Link to={adresses.parametres}>Paramètres</Link> });
    if (avecEntreeReprise(session)) ajouter({ key: ENTREE_REPRISE, icon: <CloudUploadOutlined aria-hidden />, title: 'Reprise de données', label: <Link to={adresses.reprises}>Reprise de données</Link> });
    return groupes;
  }, [meta, session]);
  // Les mêmes entrées, pour la fenêtre « Aller à ».
  const ouvrables = useMemo((): EntreeOuvrable[] => [
    ...meta.menu.flatMap((groupe) => groupe.items.map((e) => ({ cle: e.id, libelle: e.label, groupe: groupe.group, icone: e.icon ?? 'file-text', adresse: adresses.ecran(e.screen), ecran: e.screen }))),
    ...(avecEntreeParametres(meta) ? [{ cle: ENTREE_PARAMETRES, libelle: 'Paramètres', groupe: GROUPE_ADMINISTRATION, icone: 'settings', adresse: adresses.parametres }] : []),
    ...(avecEntreeReprise(session) ? [{ cle: ENTREE_REPRISE, libelle: 'Reprise de données', groupe: GROUPE_ADMINISTRATION, icone: 'upload', adresse: adresses.reprises }] : []),
  ], [meta, session]);
  const nomDeLEcran = useCallback((r: Reference) => entreeDeMenu(meta, r)?.entree.label ?? meta.screens[r]?.title ?? '', [meta]);

  const nom = meta.app.label ?? meta.app.name;
  const logo = ressourceDuTheme(meta.app.designSystem?.logo);
  const marque = (
    <Link className="df-marque" to={adresses.accueil}>
      {logo ? <img className="df-logo" src={logo} alt="" /> : <span className="df-logo-lettre" aria-hidden="true">{nom.trim().charAt(0).toUpperCase()}</span>}
      <span className="df-marque-nom">{nom}</span>
    </Link>
  );
  return (
    <div className="df-application">
      {publique.trial ? <Suspense fallback={null}><BarreDEssai /></Suspense> : null}
      <a className="df-evitement" href="#df-contenu">Aller au contenu</a>
      <Layout className="df-coquille" hasSider>
        <Layout.Sider className="df-menu" width={248} theme="light" collapsedWidth={etroit ? 0 : 56} trigger={null} collapsed={replie}>
          {marque}
          <nav aria-label="Menu principal">
            <Menu mode="inline" selectedKeys={courante ? [courante] : []} items={entrees} onClick={() => setMenuOuvert(false)} />
          </nav>
          {etroit ? null : (
            <Button
              className="df-replier"
              type="text"
              icon={replie ? <MenuUnfoldOutlined aria-hidden /> : <MenuFoldOutlined />}
              aria-label={replie ? 'Déplier le menu' : 'Replier le menu'}
              aria-expanded={!replie}
              onClick={() => apparence.changer({ menuReplie: !replie })}
            >
              {replie ? null : 'Replier'}
            </Button>
          )}
        </Layout.Sider>
        {etroit && !replie ? <button type="button" className="df-voile" aria-label="Fermer le menu" onClick={() => setMenuOuvert(false)} /> : null}
        <Layout>
          <Layout.Header className="df-entete">
            {etroit ? (
              <>
                <Button className="df-bascule" type="text" icon={<MenuOutlined aria-hidden />} aria-label={replie ? 'Afficher le menu' : 'Masquer le menu'} aria-expanded={!replie} onClick={() => setMenuOuvert(replie)} />
                {marque}
              </>
            ) : null}
            <div className="df-entete-fil" id="df-entete-fil">{etroit ? null : <FilDAriane />}</div>
            <div className="df-entete-actions">
              <AllerA entrees={ouvrables} taches={taches.data ?? 0} ici={entreeDeMenu(meta, ref)?.entree.screen ?? null} nomDeLEcran={nomDeLEcran} />
              <Badge count={taches.data ?? 0} size="small" offset={[-4, 4]}>
                <Button type="text" className="df-entete-bouton" icon={<CarryOutOutlined aria-hidden />} aria-label={`Mes tâches : ${taches.data ?? 0} en attente`} aria-current={pathname === adresses.taches ? 'page' : undefined} onClick={() => void naviguer(adresses.taches)}>
                  <span className="df-entete-libelle">Mes tâches</span>
                </Button>
              </Badge>
              <Cloche />
              <Dropdown
                trigger={['click']}
                placement="bottomRight"
                menu={{ items: [
                  ...(meta.replacements ? [{ key: 'remplacements', icon: <UserSwitchOutlined aria-hidden />, label: 'Remplacements', onClick: () => void naviguer(adresses.remplacements) }] : []),
                  { key: 'deconnexion', icon: <LogoutOutlined aria-hidden />, label: 'Se déconnecter', onClick: () => void fournisseur.deconnecter() },
                ] }}
                popupRender={(menu) => (
                  <div className="df-compte-carte df-surgissant">
                    <span className="df-utilisateur-detail">{session.label}<br /><span className="df-discret">{session.login}{session.roles.length ? ` · ${session.roles.join(', ')}` : ''}</span></span>
                    <ReglagesDApparence />
                    <div className="df-compte-pied">{menu}</div>
                  </div>
                )}
              >
                <Button type="text" className="df-entete-bouton df-utilisateur">
                  <Avatar size="small" className="df-utilisateur-avatar" aria-hidden>{initiales(session.label)}</Avatar>
                  <span className="df-masque">Compte de </span>
                  <span className="df-entete-libelle">{session.label}</span>
                </Button>
              </Dropdown>
            </div>
          </Layout.Header>
          <div className="df-corps">
            <Layout.Content className="df-contenu">
              {/* Layout.Content est déjà le repère <main> : un second <main> imbriqué troublerait les lecteurs d'écran. */}
              <div id="df-contenu" tabIndex={-1}>
                <Outlet />
              </div>
            </Layout.Content>
            {/* Place de la fiche ouverte à côté de sa liste (ecrans/Panneau.tsx). */}
            <div id="df-emplacement-du-panneau" />
          </div>
        </Layout>
        {publique.trial && publique.studio ? <Suspense fallback={null}><PanneauPourquoi /></Suspense> : null}
      </Layout>
    </div>
  );
}
