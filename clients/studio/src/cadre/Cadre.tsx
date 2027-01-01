// Cadre de la page : barre du haut (projet, version et main, recherche, essai, compte), menu, avis, contenu, panneau de
// détail. Sur un téléphone, le menu s'ouvre par-dessus la page et le panneau prend tout l'écran.
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Button, Dialog, DialogTrigger, Link, Menu, MenuItem, MenuSection, MenuTrigger, Header, Modal, ModalOverlay, Popover, Separator } from 'react-aria-components';
import { Bouton, Bulle, heure, jour, pluriel, BoutonIcone } from '../atelier/base';
import { Icone } from '../atelier/Icone';
import { Confirmation, EtatSaisie } from '../atelier/saisie';
import { appeler, appelerStudio, PROJET_WEB } from '../api/client';
import { agirSurLaMain, lectureDe, liaison, message, useWeb } from '../api/etat';
import { useConversation, useIndex, useProjet, usePropositions } from '../api/requetes';
import { apresLesSaisies, direEchec, statut } from '../api/saisies';
import type { ProjetWeb } from '../api/types';
import { creerMagasin, useMagasin } from '../magasin';
import { Avis } from './Avis';
import { entreeDe, menu, ONGLETS, utilisees, type Entree } from './menu';
import { ouvrirPalette, Palette } from './Palette';
import { assistantOuvert } from '../metier/assistant';
import { adresseNouveau } from '../metier/scenarios';
import { regleACreer } from '../metier/LienCreerRegle';
import { conditionAEcrire } from '../metier/condition/LienCondition';
import { PanneauDetail } from './Panneau';
import { abandonner, PAGES, question, useRoute } from './route';
import { seDeconnecter } from './seance';

const FenetreRegle = lazy(() => import('../metier/CreerRegle'));
const FenetreCondition = lazy(() => import('../metier/condition/Fenetre'));

declare global { interface Window { defarTheme?: { sombre(): boolean; choix(): string; basculer(): void } } }

const CLE_MENU = 'defar-menu-replie';
/** Menu latéral replié, sur un ordinateur ; le choix est gardé dans ce navigateur. */
const menuReplie = creerMagasin((() => { try { return localStorage.getItem(CLE_MENU) === '1'; } catch { return false; } })());
/** Une page qui a besoin de toute la largeur replie le menu en icônes le temps qu'elle est là, sans toucher au choix gardé. */
export function useMenuReplie() {
  useEffect(() => {
    const avant = menuReplie.lire();
    menuReplie.poser(true);
    return () => { if (menuReplie.lire()) menuReplie.poser(avant); };
  }, []);
}
export function basculerMenu() {
  menuReplie.poser((x) => !x);
  try { if (menuReplie.lire()) localStorage.setItem(CLE_MENU, '1'); else localStorage.removeItem(CLE_MENU); } catch { /* gardé dans la page */ }
}

const initiales = (nom: string) => nom.split(/[\s.@-]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');

/** Entrées de « Plus » déjà remontées pour ce projet : une fois en haut, elles ne bougent plus. */
function useRemontees(projet: any, index: any): string[] {
  const cle = `defar-menu:${PROJET_WEB ?? projet?.app.nom ?? ''}`;
  const [gardees, setGardees] = useState<string[]>([]);
  useEffect(() => { try { setGardees(JSON.parse(localStorage.getItem(cle) ?? '[]')); } catch { /* rien de gardé */ } }, [cle]);
  const maintenant = utilisees(projet, index).filter((x) => !gardees.includes(x)).join();
  useEffect(() => {
    if (!maintenant || !projet) return;
    setGardees((g) => { const s = [...new Set([...g, ...maintenant.split(',')])]; try { localStorage.setItem(cle, JSON.stringify(s)); } catch { /* gardé dans la page */ } return s; });
  }, [maintenant, cle, projet]);
  return gardees;
}

function MenuLateral({ apres }: { apres?: () => void }) {
  const r = useRoute();
  const { data: projet } = useProjet();
  const { data: index } = useIndex();
  const { data: propositions } = usePropositions();
  const { data: conv } = useConversation();
  const w = useWeb();
  const remontees = useRemontees(projet, index);
  const groupes = menu({ projet, index, propositions, conversation: conv?.conversation, assistant: !w || Boolean(w.assistant), remontees });
  const actif = entreeDe(r.vue);
  const [plus, setPlus] = useState(false);
  // Replié, le menu est une colonne d'icônes : le libellé reste lu par les lecteurs d'écran et se montre au survol.
  const rail = useMagasin(menuReplie) && !apres;
  const entree = (e: Entree) => {
    const lien = (
      <Link className="menu-lien" href={e.href} aria-current={actif === e.cle ? 'page' : undefined} onPress={apres}>
        <Icone nom={e.icone} /><span className="menu-libelle">{e.libelle}</span>{e.compteur ? <span className={`compteur${e.alerte ? ' est-alerte' : ''}`}>{e.compteur}<span className="sr"> {e.quoi}</span></span> : null}
      </Link>
    );
    return <li key={e.cle}>{rail ? <Bulle cote texte={e.libelle}>{lien}</Bulle> : lien}</li>;
  };
  const autres = <Button className="menu-lien menu-plus" aria-expanded={plus} onPress={() => setPlus(!plus)}><Icone nom={plus ? 'haut' : 'bas'} /><span className="menu-libelle">{plus ? 'Moins' : 'Plus'}</span></Button>;
  const bascule = <Button className="menu-lien menu-replier" aria-keyshortcuts="Control+\\" onPress={basculerMenu}><Icone nom="volet" /><span className="menu-libelle">{rail ? 'Déplier le menu' : 'Replier le menu'}</span></Button>;
  return (
    <>
      <nav className="menu" aria-label="Studio">
        {groupes.map((g) => {
          const deplie = plus || g.plus?.some((e) => e.cle === actif);
          return (
            <section key={g.titre ?? 'tete'}>{g.titre && <h2>{g.titre}</h2>}
              <ul>{g.entrees.map(entree)}{deplie && g.plus?.map(entree)}
                {g.plus && g.plus.length > 0 && !g.plus.some((e) => e.cle === actif) && <li>{rail ? <Bulle cote texte={plus ? 'Moins' : 'Plus'}>{autres}</Bulle> : autres}</li>}
              </ul></section>
          );
        })}
      </nav>
      {!apres && <div className="menu-pied">{rail ? <Bulle cote texte="Déplier le menu (Ctrl+\)">{bascule}</Bulle> : bascule}</div>}
    </>
  );
}

/** Menu du projet : ses pages propres, et dans le Studio Web les autres projets. */
function MenuProjet() {
  const w = useWeb();
  const { data: projet } = useProjet();
  const [autres, setAutres] = useState<any[] | null>(null);
  const nom = w?.libelle ?? projet?.app.label ?? 'Studio';
  const etatDe = (p: any) => {
    const qui = p.main ? (p.main.id === w!.moi.id ? 'vous modifiez' : `${p.main.nom.split(' ')[0]} modifie`) : 'personne ne modifie';
    return p.archive ? 'Archivé' : p.resume?.brouillon ? `Brouillon, ${qui}` : p.resume?.version ? `Version du ${jour(p.resume.version.date)}` : 'Jamais publié';
  };
  // Dans le studio local, il n'y a ni membres ni autres projets : le nom mène à la page « Application ».
  if (!w) return <a className="barre-projet" href="#/modele/application"><strong>{nom}</strong></a>;
  return (
    <MenuTrigger onOpenChange={(o) => { if (o) appelerStudio('GET', '/studio/projets').then((r) => setAutres(r.projets)).catch(() => setAutres([])); }}>
      <Button className="barre-projet" aria-label={`Projet ${nom}`}><strong>{nom}</strong><Icone nom="bas" taille={12} /></Button>
      <Popover className="surface-flottante" placement="bottom start">
        <Menu className="menu-actions" aria-label={`Projet ${nom}`}>
          <MenuItem href="#/membres" className="menu-actions-geste"><Icone nom="membres" taille={16} /><span>Membres</span></MenuItem>
          <Separator />
            <MenuSection><Header>Changer de projet</Header>
              {(autres ?? []).filter((p) => p.id !== w.id).map((p) => <MenuItem key={p.id} id={p.id} textValue={p.libelle} href={`/p/${p.id}/`} className="menu-actions-geste"><span>{p.libelle}<small>{etatDe(p)}</small></span></MenuItem>)}
              <MenuItem href="/" className="menu-actions-geste"><span>{autres ? 'Tous mes projets' : 'Tous mes projets (lecture…)'}</span></MenuItem>
            </MenuSection>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}

/** Ce que l'on regarde (brouillon ou version) et qui le modifie ; la main se prend, se rend et se reprend ici. */
function Contexte({ w }: { w: ProjetWeb }) {
  const { data: projet } = useProjet();
  const [ouvert, setOuvert] = useState(false);
  const [confirme, setConfirme] = useState(false);
  const b = projet?.brouillon;
  const v = w.version;
  const { main, moi, droit } = w;
  const aMoi = main?.id === moi.id;
  const nom = b ? (v ? `Brouillon, ${pluriel(b.etapes ?? 0, 'étape')}` : 'Premier brouillon') : v ? `Version du ${jour(v.date)}` : 'Jamais publié';
  const origine = b ? (v ? `Il part de la version du ${jour(v.date)}, « ${v.phrase} », par ${v.par.nom}.` : 'Ce projet n\'a encore jamais été publié.') : v ? `« ${v.phrase} ». Aucun brouillon en cours.` : 'Aucun brouillon en cours.';
  const qui = aMoi ? 'Vous modifiez' : main ? `${main.nom.split(' ')[0]} modifie` : w.archive ? 'Archivé' : 'Personne ne modifie';
  const texte = aMoi ? 'Les autres membres lisent et essaient pendant ce temps. La main se rend d\'elle-même après 30 minutes sans saisie.'
    : w.archive ? 'Ce projet est archivé : vous pouvez le lire, l\'essayer et exporter ses versions. Pour le modifier, demandez à l\'administrateur du studio de le rouvrir.'
      : droit === 'lecteur' ? 'Votre droit sur ce projet est Lecteur : vous lisez et vous essayez.'
        : main ? (droit === 'responsable' ? `Dernière saisie à ${heure(main.derniere)}. En tant que responsable, vous pouvez reprendre la main.` : 'Vous lisez et vous essayez. Un avis vous le dira dès que la main se libérera.')
          : `${b ? 'Votre première saisie prend la main.' : 'Votre première saisie ouvre un brouillon et prend la main.'}${w.demande ? ' Cela annule la demande de publication en attente.' : ''}`;
  const agir = (a: 'prendre' | 'rendre' | 'reprendre') => { setOuvert(false); agirSurLaMain(a).catch(direEchec('Action impossible')); };
  return (
    <DialogTrigger isOpen={ouvert} onOpenChange={(o) => { setOuvert(o); if (o) setConfirme(false); }}>
      <Button className="barre-contexte" aria-label={`${nom}. ${qui}. Voir le détail`}><span className="barre-large">{nom}</span><strong>{qui}</strong>{aMoi && <Icone nom="crayon" taille={14} />}</Button>
      <Popover className="surface-flottante" placement="bottom start"><Dialog className="contexte" aria-label="Version et prise en main">
        {confirme && main ? (
          <><h2>Reprendre la main à {main.nom} ?</h2><p>Son travail est gardé : {b ? 'le brouillon conserve ses étapes, à son nom, et vous continuez à partir de là.' : 'aucun brouillon n\'est ouvert.'}</p><p className="aide">Dernière saisie à {heure(main.derniere)}. {main.nom} passera en lecture et verra que vous avez repris la main.</p>
            <div className="gestes"><Bouton variante="principal" onPress={() => agir('reprendre')}>Reprendre la main</Bouton><Bouton variante="nu" onPress={() => setConfirme(false)}>Annuler</Bouton></div></>
        ) : (
          <><h2>Ce que vous voyez</h2><p><strong>{nom}</strong></p><p className="aide">{origine}</p>{b && <p><a href="#/brouillon">Voir les étapes du brouillon</a></p>}
            <h2>Qui modifie</h2><p><strong>{aMoi ? `Vous, depuis ${heure(main!.depuis)}` : main ? `${main.nom}, depuis ${heure(main.depuis)}` : 'Personne pour l\'instant'}</strong></p><p className="aide">{texte}</p>
            {aMoi ? <Bouton onPress={() => agir('rendre')}>Rendre la main</Bouton> : main && droit === 'responsable' && !w.archive ? <Bouton onPress={() => setConfirme(true)}>Reprendre la main…</Bouton> : !main && b && !lectureDe(w) ? <Bouton onPress={() => agir('prendre')}>Prendre la main</Bouton> : null}</>
        )}
      </Dialog></Popover>
    </DialogTrigger>
  );
}

function Compte({ w }: { w: ProjetWeb }) {
  const t = window.defarTheme;
  return (
    <MenuTrigger>
      <Button className="barre-compte" aria-label={`Compte de ${w.moi.nom}`}><span aria-hidden="true">{initiales(w.moi.nom)}</span></Button>
      <Popover className="surface-flottante" placement="bottom end"><Menu className="menu-actions" aria-label={`Compte de ${w.moi.nom}`}>
        {t ? <MenuItem className="menu-actions-geste" onAction={() => t.basculer()}>Passer au thème {t.sombre() ? 'clair' : 'sombre'}</MenuItem> : null}
        {w.moi.administrateur ? <MenuItem className="menu-actions-geste" href="/administration/personnes">Administration du studio</MenuItem> : null}
        <MenuItem className="menu-actions-geste" href="/agents">Agents connectés</MenuItem>
        {w.moi.motDePasse ? <MenuItem className="menu-actions-geste" href="/mot-de-passe">Changer mon mot de passe</MenuItem> : null}
        <MenuItem className="menu-actions-geste" onAction={() => void seDeconnecter()}>Se déconnecter</MenuItem>
      </Menu></Popover>
    </MenuTrigger>
  );
}

/** Lance l'application à l'essai : sur l'état du brouillon, la dernière saisie comprise. */
export async function essayer() {
  const avant = statut.lire();
  // Dans le studio local, l'onglet s'ouvre pendant le geste, sans quoi le navigateur le bloquerait.
  const onglet = PROJET_WEB ? null : window.open('', '_blank');
  await apresLesSaisies();
  const apres = statut.lire();
  if (apres !== avant && apres?.etat === 'refus') { onglet?.close(); message.poser({ ton: 'attention', titre: 'L\'essai n\'est pas lancé', texte: 'Votre dernière saisie n\'est pas enregistrée. Corrigez-la, ou cliquez encore sur « Essayer » pour partir sans elle.' }); return; }
  message.poser({ ton: 'info', titre: 'Démarrage de l\'essai…' });
  try {
    const r = await appeler('POST', '/api/essayer', {});
    sessionStorage.setItem(ESSAI_LANCE, '1');
    if (PROJET_WEB) { location.assign(`${r.url}#${new URLSearchParams({ theme: window.defarTheme?.choix() ?? 'auto', retour: location.hash })}`); return; }
    if (onglet) onglet.location.href = r.url;
    message.poser({ ton: 'succes', titre: 'L\'application est ouverte à l\'essai', texte: 'Elle tourne sur les données d\'essai, dans un autre onglet. Ce que vous y ferez pourra devenir un scénario, dans « Scénarios ».', liens: [{ libelle: 'Ouvrir l\'essai', href: r.url }] });
  } catch (e) { onglet?.close(); direEchec('L\'essai n\'a pas démarré')(e); }
}

const ESSAI_LANCE = 'defar.essai-lance';
/** Au retour de l'essai : ce qu'on vient d'y faire peut devenir un scénario, on le propose une fois, là où l'on revient. */
function useRetourDEssai() {
  useEffect(() => {
    const voir = async () => {
      if (!sessionStorage.getItem(ESSAI_LANCE) || document.visibilityState === 'hidden') return;
      const e = await appeler<{ gestes: number; module?: string; fonctionnalite?: string }>('GET', '/api/scenarios/essai').catch(() => null);
      if (!e?.gestes || !e.module || !sessionStorage.getItem(ESSAI_LANCE)) return;
      sessionStorage.removeItem(ESSAI_LANCE);
      if (location.hash.startsWith('#/modele/scenarios')) return; // la page le propose déjà
      message.poser({ ton: 'info', titre: `Votre essai compte ${pluriel(e.gestes, 'geste')}`, texte: 'Gardez-le comme scénario : il se rejouera seul après chaque changement.', liens: [{ libelle: 'En faire un scénario', href: `${adresseNouveau(e.module, e.fonctionnalite!)}&essai=1` }] });
    };
    void voir();
    window.addEventListener('focus', voir);
    return () => window.removeEventListener('focus', voir);
  }, []);
}

function Onglets({ vue }: { vue: string }) {
  const w = useWeb();
  const onglets = ONGLETS[entreeDe(vue)]?.filter((o) => !o.web || w);
  if (!onglets || onglets.length < 2) return null;
  return <nav className="onglets" aria-label="Dans cette partie">{onglets.map((o) => <a key={o.vue} href={o.href} aria-current={o.vue === vue || o.aussi?.includes(vue) ? 'page' : undefined}>{o.libelle}</a>)}</nav>;
}

function Question() {
  const q = useMagasin(question);
  if (!q) return null;
  return (
    <ModalOverlay isOpen className="voile" isDismissable onOpenChange={(o) => { if (!o) question.poser(null); }}><Modal className="fenetre"><Dialog role="alertdialog" className="fenetre-contenu" aria-label="Saisie non enregistrée">
      <h2>Quitter sans enregistrer ?</h2><p>{q.quoi.join(', ')} : cette saisie n'est pas enregistrée et serait perdue.</p>
      <div className="gestes est-fin"><Bouton autoFocus onPress={() => question.poser(null)}>Rester</Bouton><Bouton variante="danger" onPress={abandonner}>Quitter sans enregistrer</Bouton></div>
    </Dialog></Modal></ModalOverlay>
  );
}

const PanneauAssistant = lazy(() => import('../vues/assistant/Panneau'));
export function Cadre({ children }: { children: ReactNode }) {
  const r = useRoute();
  const w = useWeb();
  const { data: projet } = useProjet();
  const etat = useMagasin(liaison);
  const replie = useMagasin(menuReplie);
  const [tiroir, setTiroir] = useState(false);
  const regle = useMagasin(regleACreer);
  const condition = useMagasin(conditionAEcrire);
  const demande = useMagasin(assistantOuvert);
  const avecAssistant = demande && r.vue !== 'assistant';
  const panneau = JSON.stringify(r.panneau);
  // Un élément ouvert ensuite prend la place de l'assistant ; ce qu'on lui écrivait est gardé.
  useEffect(() => { assistantOuvert.poser(false); }, [panneau]);
  useRetourDEssai();
  const page = PAGES[r.vue];
  useEffect(() => { document.title = [page, w?.libelle ?? projet?.app.label ?? 'Studio defar'].join(' · '); }, [page, w?.libelle, projet?.app.label]);
  return (
    <div className={`cadre${replie ? ' est-replie' : ''}`}>
      <a className="evitement" href="#contenu" onClick={(e) => { e.preventDefault(); document.getElementById('contenu')?.focus(); }}>Aller au contenu</a>
      <header className="barre">
        <div className="barre-tiroir"><DialogTrigger isOpen={tiroir} onOpenChange={setTiroir}><BoutonIcone nom="Menu" icone="menu" />
          <ModalOverlay className="voile est-tiroir" isDismissable><Modal className="tiroir"><Dialog aria-label="Menu"><MenuLateral apres={() => setTiroir(false)} /></Dialog></Modal></ModalOverlay></DialogTrigger></div>
        {w && <Bulle texte="Mes projets"><Button className="bouton-icone barre-large" aria-label="Mes projets" onPress={() => location.assign('/')}><Icone nom="application" /></Button></Bulle>}
        <MenuProjet />
        {w ? <Contexte w={w} /> : projet?.brouillon && <a className="barre-contexte" href="#/brouillon">Brouillon, {pluriel(projet.brouillon.etapes ?? 0, 'étape')}</a>}
        <EtatSaisie />
        {etat === 'repli' && <span className="barre-etat" role="status">Liaison interrompue</span>}
        <button type="button" className="barre-chercher" aria-label="Chercher ou agir" aria-keyshortcuts="/ Control+K" onClick={() => ouvrirPalette()}><Icone nom="chercher" taille={16} /><span>Chercher ou agir</span><kbd>/</kbd></button>
        <Bouton icone="jouer" onPress={() => void essayer()} aria-label="Essayer l'application">Essayer</Bouton>
        {w && <Compte w={w} />}
      </header>
      <aside className="cadre-menu"><MenuLateral /></aside>
      <main id="contenu" className="cadre-contenu" tabIndex={-1}><Avis /><Onglets vue={r.vue} />{children}</main>
      {avecAssistant ? <Suspense fallback={null}><PanneauAssistant /></Suspense> : <PanneauDetail />}
      <Confirmation /><Question /><Palette />
      {regle && <Suspense fallback={null}><FenetreRegle /></Suspense>}
      {condition && <Suspense fallback={null}><FenetreCondition /></Suspense>}
    </div>
  );
}
