// Coquille de l'application : barre du haut, menu latéral par groupes, fil d'Ariane, contenu.
// Tout vient des métadonnées : nom, menu, utilisateur ; rien n'est propre à une application.
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { Avatar, Badge, Breadcrumb, Button, Dropdown, Layout, Menu } from 'antd';
import { CarryOutOutlined, CloudUploadOutlined, LogoutOutlined, MenuFoldOutlined, MenuUnfoldOutlined, SettingOutlined } from '@ant-design/icons';
import type { EntreeDeMenu, GroupeDeMenu, MetaApplication, MetaSession, Reference } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { cles, initiales, ressourceDuTheme } from '../outils';
import { icone } from '../rendu/icones';
import { normaliserEcran, parcourir } from '../rendu/noeuds';
import { Cloche } from './Notifications';

// La barre du mode essai n'est téléchargée que par une application à l'essai.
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

function FilDAriane() {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const { pathname } = useLocation();
  const { ref, id, creation } = useEcranCourant();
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
  else if (pathname === adresses.notifications) elements.push({ key: 'notifications', title: 'Notifications' });
  else if (pathname === adresses.parametres) elements.push({ key: 'parametres', title: 'Paramètres' });
  else if (pathname === adresses.reprises) elements.push({ key: 'reprise', title: 'Reprise de données' });
  else if (pathname.startsWith(`${adresses.reprises}/`)) {
    elements.push({ key: 'reprise', title: <Link to={adresses.reprises}>Reprise de données</Link> });
    elements.push({ key: 'reprise-courante', title: pathname.includes('/lots/') ? 'Compte rendu' : 'Reprise' });
  }
  else if (ecran && ref) {
    // Un écran qui dessine son propre fil d'Ariane le garde.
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

export function Coquille() {
  const { api, fournisseur, publique } = useSocle();
  const { cle, meta, session } = useApplication();
  const naviguer = useNavigate();
  const { pathname } = useLocation();
  const { ref } = useEcranCourant();
  const [replie, setReplie] = useState(false);
  const [etroit, setEtroit] = useState(false);

  const taches = useQuery({ queryKey: cles.nombreDeTaches(cle), queryFn: ({ signal }) => api.nombreDeTaches(signal), refetchInterval: RAFRAICHISSEMENT });
  const courante = pathname === adresses.parametres ? ENTREE_PARAMETRES
    : pathname === adresses.reprises || pathname.startsWith(`${adresses.reprises}/`) ? ENTREE_REPRISE
      : entreeDeMenu(meta, ref)?.entree.id;
  const entrees = useMemo(() => {
    const groupes = meta.menu.map((groupe, i) => ({
      type: 'group' as const,
      key: `groupe-${i}`,
      label: groupe.group,
      children: groupe.items.map((entree) => ({
        key: entree.id,
        icon: icone(entree.icon ?? 'file-text'),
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
    if (avecEntreeParametres(meta)) ajouter({ key: ENTREE_PARAMETRES, icon: <SettingOutlined />, label: <Link to={adresses.parametres}>Paramètres</Link> });
    if (avecEntreeReprise(session)) ajouter({ key: ENTREE_REPRISE, icon: <CloudUploadOutlined />, label: <Link to={adresses.reprises}>Reprise de données</Link> });
    return groupes;
  }, [meta, session]);

  const nom = meta.app.label ?? meta.app.name;
  const logo = ressourceDuTheme(meta.app.designSystem?.logo);
  return (
    <div className="df-application">
      {publique.trial ? <Suspense fallback={null}><BarreDEssai /></Suspense> : null}
      <a className="df-evitement" href="#df-contenu">Aller au contenu</a>
      <Layout className="df-coquille">
        <Layout.Header className="df-entete">
          <Button
            className="df-bascule"
            type="text"
            icon={replie ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            aria-label={replie ? 'Afficher le menu' : 'Masquer le menu'}
            aria-expanded={!replie}
            onClick={() => setReplie(!replie)}
          />
          <Link className="df-marque" to={adresses.accueil}>
            {logo ? <img className="df-logo" src={logo} alt="" /> : null}
            <span className="df-marque-nom">{nom}</span>
          </Link>
          <div className="df-entete-actions">
            <Badge count={taches.data ?? 0} size="small" offset={[-4, 4]}>
              <Button type="text" className="df-entete-bouton" icon={<CarryOutOutlined />} aria-label={`Mes tâches : ${taches.data ?? 0} en attente`} aria-current={pathname === adresses.taches ? 'page' : undefined} onClick={() => void naviguer(adresses.taches)}>
                <span className="df-entete-libelle">Tâches</span>
              </Button>
            </Badge>
            <Cloche />
            <Dropdown
              trigger={['click']}
              placement="bottomRight"
              menu={{
                items: [
                  { key: 'qui', type: 'group', label: <span className="df-utilisateur-detail">{session.label}<br /><span className="df-discret">{session.login}{session.roles.length ? ` · ${session.roles.join(', ')}` : ''}</span></span> },
                  { type: 'divider' },
                  { key: 'deconnexion', icon: <LogoutOutlined />, label: 'Se déconnecter', onClick: () => void fournisseur.deconnecter() },
                ],
              }}
            >
              <Button type="text" className="df-entete-bouton df-utilisateur" aria-label={`Compte de ${session.label}`}>
                <Avatar size="small" className="df-utilisateur-avatar">{initiales(session.label)}</Avatar>
                <span className="df-entete-libelle">{session.label}</span>
              </Button>
            </Dropdown>
          </div>
        </Layout.Header>
        <Layout>
          <Layout.Sider
            className="df-menu"
            width={248}
            theme="light"
            breakpoint="lg"
            collapsedWidth={0}
            trigger={null}
            collapsed={replie}
            onBreakpoint={(casse) => { setEtroit(casse); setReplie(casse); }}
          >
            <nav aria-label="Menu principal">
              <Menu mode="inline" selectedKeys={courante ? [courante] : []} items={entrees} onClick={() => { if (etroit) setReplie(true); }} />
            </nav>
          </Layout.Sider>
          <Layout.Content className="df-contenu">
            <FilDAriane />
            {/* Layout.Content est déjà le repère <main> : un second <main> imbriqué troublerait les lecteurs d'écran. */}
            <div id="df-contenu" tabIndex={-1}>
              <Outlet />
            </div>
          </Layout.Content>
        </Layout>
      </Layout>
    </div>
  );
}
