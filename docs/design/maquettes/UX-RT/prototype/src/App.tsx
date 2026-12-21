import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { App as AntApp, Badge, Breadcrumb, Button, ConfigProvider, Drawer, Dropdown, Input, Layout, Menu, Modal, Segmented, Select, Splitter, Tooltip, theme as antTheme } from 'antd';
import frFR from 'antd/locale/fr_FR';
import { ArrowLeftOutlined, BellOutlined, CheckSquareOutlined, CloseOutlined, ExpandOutlined, FileTextOutlined, ShopOutlined, AppstoreOutlined, BarChartOutlined, InboxOutlined, ShoppingCartOutlined, UpOutlined, DownOutlined, SearchOutlined, ApartmentOutlined, MenuFoldOutlined, MenuUnfoldOutlined, BgColorsOutlined, LogoutOutlined, TagsOutlined, MenuOutlined, ReloadOutlined } from '@ant-design/icons';
import 'dayjs/locale/fr';
import dayjs from 'dayjs';
import { ACCENTS, ORGANISATIONS, themeAntd, variablesCss, type Densite } from './jetons';
import { DEMANDE, FOURNISSEUR, type Entite } from './modele';
import { DEMANDES, FOURNISSEURS, PERSONAS, aTraiterPar, actionsPermises, CIRCUIT, AUJOURDHUI } from './donnees';
import { DataGrid, appliquer, etatInitial, TAILLE_PAGE, type EtatListe } from './composants/DataGrid';
import { RecordDetail } from './composants/RecordDetail';
import { Nouveau, Personne, Touche } from './composants/petits';
import { Direction } from './Direction';
import { GalerieSuivi } from './GalerieSuivi';
import { ChoisirADroite, ListeCompacte, MesTaches, SelecteurConteneur, type Conteneur } from './composants/Conteneurs';
import * as f from './format';
import { EtatErreur, BandeauPartiel, SqueletteFiche, SIMULATIONS, type Simulation } from './composants/Etats';
import { changementsDe } from './suivi';
import { FormulaireCourt, FormulaireLong, commencer, saisieVide, sale, total, modifie, type Conflit, type Erreurs } from './composants/Formulaires';

dayjs.locale('fr');

type Ecran = 'demandes' | 'fournisseurs' | 'direction' | 'suivi' | 'taches';
type Mode = 'liste' | 'centre' | 'split' | 'page';

export default function App() {
  const [themeChoisi, setThemeChoisi] = useState<'clair' | 'sombre' | 'systeme'>('clair');
  const [densite, setDensite] = useState<Densite>('compacte');
  const [accentCle, setAccentCle] = useState('bleu');
  const [organisationCle, setOrganisationCle] = useState('standard');
  const organisation = ORGANISATIONS[organisationCle] ?? ORGANISATIONS.standard;
  const [personaCle, setPersonaCle] = useState('moussa');
  const systemeSombre = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = themeChoisi === 'systeme' ? (systemeSombre ? 'sombre' : 'clair') : themeChoisi;
  // Un thème d'organisation qui porte une marque verrouille l'accent du projet (décision à valider, conception-theme-bceao.md).
  const accent = organisation.accent ?? ACCENTS[accentCle];
  const cfg = useMemo(() => themeAntd(theme, accent, densite, { dark: antTheme.darkAlgorithm, compact: antTheme.compactAlgorithm, defaut: antTheme.defaultAlgorithm }, organisation), [theme, accent, densite, organisation]);

  // Paramètres d'adresse pour les captures (?theme=sombre&densite=confortable&persona=fatou&ecran=…&peek=D1&mode=page)
  const params = new URLSearchParams(location.search);
  useEffect(() => {
    if (params.get('theme')) setThemeChoisi(params.get('theme') as any);
    if (params.get('densite')) setDensite(params.get('densite') as any);
    if (params.get('accent')) setAccentCle(params.get('accent')!);
    if (params.get('organisation')) setOrganisationCle(params.get('organisation')!);
    if (params.get('persona')) setPersonaCle(params.get('persona')!);
  }, []);

  useLayoutEffect(() => {
    const v = variablesCss(theme, accent, densite, organisation);
    for (const [k, val] of Object.entries(v)) document.documentElement.style.setProperty(k, val);
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.densite = densite;
    document.documentElement.dataset.organisation = organisation.cle;
  }, [theme, accent, densite, organisation]);

  return (
    <ConfigProvider theme={cfg as any} locale={frFR}>
      <AntApp>
        <Prototype {...{ themeChoisi, setThemeChoisi, densite, setDensite, accentCle, setAccentCle, organisationCle, setOrganisationCle, personaCle, setPersonaCle, theme, params }} />
      </AntApp>
    </ConfigProvider>
  );
}

function Prototype(p: any) {
  const { modal, message, notification } = AntApp.useApp();
  // États simulés (sélecteur de la barre de maquette) et format d'écran (bureau, tablette ≤ 1024 px, téléphone ≤ 600 px).
  const [simuler, setSimuler] = useState<Simulation>((p.params.get('simuler') as Simulation) || (p.params.get('chargement') ? 'chargement' : 'normal'));
  const [listeRetablie, setListeRetablie] = useState(false);
  const [relance, setRelance] = useState(false);
  const [largeur, setLargeur] = useState(innerWidth);
  useEffect(() => { const r = () => setLargeur(innerWidth); addEventListener('resize', r); return () => removeEventListener('resize', r); }, []);
  const format = largeur <= 600 ? 'telephone' : largeur <= 1024 ? 'tablette' : 'bureau';
  const etroit = format !== 'bureau';
  const [menuMobile, setMenuMobile] = useState(false);
  const moi = PERSONAS.find((x) => x.cle === p.personaCle)!;
  const [ecran, setEcran] = useState<Ecran>((p.params.get('ecran') as Ecran) || 'demandes');
  const [menuReplie, setMenuReplie] = useState(false);
  const [demandes, setDemandes] = useState(() => DEMANDES.map((d) => ({ ...d })));
  const [fournisseurs] = useState(() => FOURNISSEURS.map((d) => ({ ...d })));
  const entite: Entite = ecran === 'fournisseurs' ? FOURNISSEUR : DEMANDE;
  const lignesBrutes = ecran === 'fournisseurs' ? fournisseurs : demandes;
  const lignes = useMemo(() => (simuler === 'vide' && ecran === 'demandes' ? [] : lignesBrutes).filter((d: any) => moi.cle !== 'fatou' || ecran !== 'demandes' || d.demandeur === moi.nom).map((d: any) => ({ ...d, _aTraiterPar: ecran === 'demandes' ? aTraiterPar(d) : undefined })), [lignesBrutes, moi, ecran, simuler]);

  const vueDefaut = (e: Entite) => (e === DEMANDE ? (moi.cle === 'fatou' ? 'miennes' : moi.cle === 'moussa' ? 'atraiter' : 'toutes') : e.vues[0].cle);
  const [etats, setEtats] = useState<Record<string, EtatListe>>({});
  const cleEtat = `${ecran}:${moi.cle}`;
  const etat = etats[cleEtat] ?? (p.params.get('filtres') === 'demo' && ecran === 'demandes'
    ? { ...etatInitial(entite, 'toutes'), filtres: [
        { id: 1, cle: 'etat', op: 'est', valeur: ['attente', 'validee'] },
        { id: 2, cle: 'montant', op: 'ge', valeur: 500000 },
        { id: 3, cle: 'site', op: 'est', valeur: ['Dakar'] },
        { id: 4, cle: 'dateBesoin', op: 'lt', valeur: new Date(2027, 0, 31) },
      ] }
    : etatInitial(entite, (ecran === 'demandes' && p.params.get('vue')) || vueDefaut(entite)));
  const majEtat = (e: Partial<EtatListe>) => { setEtats((x) => ({ ...x, [cleEtat]: { ...etat, ...e } })); simulerActualisation(); };

  const [peekId, setPeekId] = useState<string | undefined>(p.params.get('peek') || undefined);
  const [mode, setMode] = useState<Mode>((p.params.get('mode') as any) || 'liste');
  const origine = useRef<Mode>('liste');
  const [tailleSplit, setTailleSplit] = useState<number | string>('38%');
  const conflitMontre = useRef(false);
  const [largeurPeek, setLargeurPeek] = useState(() => { try { return Number(localStorage.getItem('df-largeur-peek')) || 560; } catch { return 560; } });
  const [saisie, setSaisie] = useState<Record<string, any> | null>(null);
  const [creation, setCreation] = useState<null | 'centre' | 'page'>(null);
  const [conflit, setConflit] = useState<Conflit | undefined>();
  const [erreursServeur, setErreursServeur] = useState<Erreurs>({});
  const conflitD3 = useRef(false);
  const [enCours, setEnCours] = useState<string | undefined>();
  const [chargement, setChargement] = useState(true);
  const [actualisation, setActualisation] = useState(false);
  const defilement = useRef<HTMLDivElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  const positionListe = useRef(0);

  useEffect(() => { setChargement(true); setListeRetablie(false); const t = setTimeout(() => setChargement(false), simuler === 'chargement' ? 1e9 : 700); return () => clearTimeout(t); }, [ecran, simuler]);
  const erreurListe = simuler === 'reseau' && !listeRetablie && ecran !== 'direction' && ecran !== 'suivi';
  const reessayerListe = () => { setRelance(true); setTimeout(() => { setRelance(false); setListeRetablie(true); }, 900); };
  // Sur tablette et téléphone, panneau latéral, centre et Split View deviennent « liste puis fiche en pleine page ».
  useEffect(() => { if (etroit && (mode === 'split' || mode === 'centre')) { origine.current = 'liste'; setMode(peekId ? 'page' : 'liste'); } }, [etroit, mode]);
  const tAct = useRef<any>();
  function simulerActualisation() { setActualisation(true); clearTimeout(tAct.current); tAct.current = setTimeout(() => setActualisation(false), 450); }

  const ordre = useMemo(() => appliquer(entite, lignes, etat, moi).map((r: any) => r.id), [entite, lignes, etat, moi]);
  const enregistrement = lignes.find((r: any) => r.id === peekId);

  // Garde de saisie : changer de dossier ou fermer demande confirmation si une saisie n'est pas enregistrée.
  const oublier = () => { setSaisie(null); setCreation(null); setConflit(undefined); setErreursServeur({}); };
  const garder = (suite: () => void) => {
    if (!sale(saisie)) { if (saisie) oublier(); return suite(); }
    modal.confirm({
      title: 'Abandonner vos modifications ?',
      content: saisie!._nouveau ? 'Votre nouvelle demande n’a pas encore été enregistrée : elle sera perdue.' : 'Votre saisie sur cette fiche n’est pas enregistrée.',
      centered: true,
      okText: 'Abandonner', okButtonProps: { danger: true }, cancelText: 'Continuer la saisie',
      onOk: () => { oublier(); suite(); },
    });
  };
  const ouvrir = (id: string) => {
    if (etroit) { garder(() => { origine.current = 'liste'; positionListe.current = defilement.current?.scrollTop ?? 0; setPeekId(id); setMode('page'); defilement.current?.scrollTo({ top: 0 }); }); return; }
    if (id === peekId) return; garder(() => setPeekId(id));
  };
  const fermer = () => garder(() => setPeekId(undefined));
  const voisin = (pas: number) => {
    const i = ordre.indexOf(peekId!);
    const j = i + pas;
    if (j < 0 || j >= ordre.length) return;
    garder(() => {
      setPeekId(ordre[j]);
      const pageCible = Math.floor(j / TAILLE_PAGE) + 1;
      if (pageCible !== etat.page) majEtat({ page: pageCible });
      requestAnimationFrame(() => document.querySelector(`tr[data-row-key="${ordre[j]}"]`)?.scrollIntoView({ block: 'nearest' }));
    });
  };
  // Passage d'un conteneur à l'autre : même dossier, même état de liste, même saisie en cours (aucune garde).
  const aller = (c: Conteneur, id = peekId) => {
    const cible: Mode = c === 'peek' ? 'liste' : c;
    if (cible === 'page') { origine.current = mode === 'split' ? 'split' : 'liste'; if (mode !== 'split') positionListe.current = defilement.current?.scrollTop ?? 0; }
    setPeekId(id);
    setMode(cible);
    if (cible === 'page') defilement.current?.scrollTo({ top: 0 });
    if (cible === 'liste' && mode === 'page') requestAnimationFrame(() => defilement.current?.scrollTo({ top: positionListe.current }));
  };
  const pleinePage = (id: string) => (id === peekId ? aller('page', id) : garder(() => aller('page', id)));
  const retourListe = () => { const o = origine.current; setMode(o); if (o === 'liste') requestAnimationFrame(() => { defilement.current?.scrollTo({ top: positionListe.current }); (document.querySelector(`tr[data-row-key="${peekId}"]`) as HTMLElement)?.focus({ preventScroll: true }); }); };
  const ouvrirSplit = (vue?: string, id?: string) => garder(() => { setEcran('demandes'); if (vue) setEtats((x) => ({ ...x, [`demandes:${moi.cle}`]: { ...(x[`demandes:${moi.cle}`] ?? etatInitial(DEMANDE, vue)), vue, page: 1 } })); setPeekId(id); setMode(etroit ? (id ? 'page' : 'liste') : 'split'); });

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const cible = e.target as HTMLElement;
      if (cible.closest('input, textarea, [contenteditable], .ant-select, .ant-picker, .ant-modal')) return;
      if (document.querySelector('.ant-modal-wrap:not([style*="display: none"])')) return;
      if (mode === 'split') {
        if (e.key === 'j') { e.preventDefault(); peekId ? voisin(1) : ordre[0] && setPeekId(ordre[0]); }
        else if (e.key === 'k') { e.preventDefault(); voisin(-1); }
        else if (e.key === 'Escape' && peekId) { e.preventDefault(); fermer(); }
      }
      if (mode === 'liste' && peekId) {
        if (e.key === 'Escape') { e.preventDefault(); fermer(); }
        else if (e.key === 'j' || (e.key === 'ArrowDown' && cible.closest('.df-peek'))) { e.preventDefault(); voisin(1); }
        else if (e.key === 'k' || (e.key === 'ArrowUp' && cible.closest('.df-peek'))) { e.preventDefault(); voisin(-1); }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); message.info('Palette de commandes : cible future (lot L5-3).'); }
    };
    addEventListener('keydown', touche);
    return () => removeEventListener('keydown', touche);
  });

  // Actions : la réussite n'est montrée qu'après la réponse du serveur (simulée ici à 700 ms).
  const serveur = (cle: string, faire: () => void, texte: string) => {
    setEnCours(cle);
    if (simuler === 'reseau' || simuler === 'session') {
      // Échec simulé : rien n'est modifié, l'action est proposée à nouveau, jamais présentée comme faite.
      const mode = simuler;
      setTimeout(() => {
        setEnCours(undefined);
        const k = 'echec-' + cle;
        const relancer = () => { notification.destroy(k); setSimuler('normal'); setTimeout(() => serveurNormal(cle, faire, texte), 0); };
        if (mode === 'reseau') notification.error({ key: k, duration: 0, placement: 'bottomRight', title: 'Action non enregistrée', description: 'Le serveur ne répond pas. Rien n’a été modifié ; votre saisie est gardée.', actions: <Button size="small" type="primary" icon={<ReloadOutlined />} onClick={relancer}>Réessayer</Button> });
        else modal.confirm({
          title: 'Votre session a expiré', icon: null, okText: 'Se reconnecter', cancelText: 'Plus tard', centered: true,
          content: <p style={{ margin: 0 }}>Pour votre sécurité, vous avez été déconnecté après une période d’inactivité. Votre action n’a pas été envoyée et votre saisie est conservée : après reconnexion, elle sera envoyée à nouveau.</p>,
          onOk: () => new Promise<void>((ok) => setTimeout(() => { ok(); setSimuler('normal'); serveurNormal(cle, faire, texte); }, 900)),
        });
      }, 700);
      return;
    }
    serveurNormal(cle, faire, texte);
  };
  const serveurNormal = (cle: string, faire: () => void, texte: string) => {
    setEnCours(cle);
    const i = ordre.indexOf(peekId!);
    const suivant = ordre.filter((x) => x !== peekId)[Math.max(0, i)];
    setTimeout(() => {
      faire(); setEnCours(undefined);
      // En Split View, la décision prise, le dossier suivant s'ouvre.
      if (mode === 'split' && ['approuver', 'refuser'].includes(cle)) { setPeekId(suivant); message.success(suivant ? `${texte} Dossier suivant ouvert.` : `${texte} Vous avez tout traité.`); }
      else message.success(texte);
    }, 700);
  };
  const majDemande = (id: string, m: (d: any) => any) => setDemandes((ds) => ds.map((d) => (d.id === id ? m({ ...d, _historique: [...d._historique] }) : d)));
  const agir = (id: string, action: string) => {
    const d = demandes.find((x) => x.id === id)!;
    const a = actionsPermises(d, moi).find((x) => x.cle === action);
    if (!a || a.refusee) return;
    const ref = d.reference;
    const acte = (x: any, o: any) => { x._historique.push({ quand: new Date(AUJOURDHUI.getTime() + 60000 * (x._historique.length + 3)), qui: moi.nom, ...o }); x._version++; return x; };
    if (action === 'approuver' && id === 'D4' && !conflitMontre.current) {
      // Traitée par quelqu'un d'autre pendant la lecture : le serveur refuse (409), la fiche est rechargée, rien n'est perdu.
      modal.confirm({
        title: `Approuver ${ref} ?`, icon: null, okText: 'Approuver', cancelText: 'Annuler',
        content: <p style={{ margin: 0 }}>Étape « {CIRCUIT[d.etape].etape} ». Votre décision sera tracée à votre nom.</p>,
        onOk: () => {
          conflitMontre.current = true;
          setEnCours('approuver');
          setTimeout(() => {
            setEnCours(undefined);
            majDemande(id, (x) => acte(Object.assign(x, { etat: 'brouillon' }), { qui: 'Oumar Fall', action: 'Retirer', de: 'En attente', vers: 'Brouillon' }));
            modal.warning({ title: `${ref} a changé pendant que vous la lisiez`, content: 'Oumar Fall a retiré sa demande à 9 h 41 : elle est revenue en brouillon. Votre approbation n’a pas été enregistrée. La fiche affichée est à jour.', okText: 'Compris' });
          }, 700);
        },
      });
      return;
    }
    if (action === 'approuver') {
      modal.confirm({
        title: `Approuver ${ref} ?`, icon: null,
        content: <div><p style={{ margin: '0 0 8px' }}>Étape « {CIRCUIT[d.etape].etape} ». Votre décision sera tracée à votre nom.</p><Input.TextArea placeholder="Commentaire (facultatif)" autoSize={{ minRows: 2 }} /></div>,
        okText: 'Approuver', cancelText: 'Annuler',
        onOk: () => serveur('approuver', () => majDemande(id, (x) => {
          acte(x, { action: `Approuver · ${CIRCUIT[x.etape].etape}` });
          if (x.etape < 2) x.etape++; else { x.etat = 'validee'; acte(x, { qui: 'Système', action: 'Valider', de: 'En attente', vers: 'Validée' }); }
          return x;
        }), `${ref} approuvée. Étape suivante : ${d.etape < 2 ? CIRCUIT[d.etape + 1].etape : 'validée'}.`),
      });
    } else if (action === 'refuser') {
      let motif = '';
      const m = modal.confirm({
        title: `Refuser ${ref} ?`, icon: null,
        content: <MotifRefus onChange={(v) => { motif = v; m.update({ okButtonProps: { danger: true, disabled: !v.trim() } }); }} />,
        okText: 'Refuser', okButtonProps: { danger: true, disabled: true }, cancelText: 'Annuler',
        onOk: () => serveur('refuser', () => majDemande(id, (x) => acte(Object.assign(x, { etat: 'refusee', motif }), { action: `Refuser · ${CIRCUIT[x.etape].etape}`, de: 'En attente', vers: 'Refusée', motif })), `${ref} refusée.`),
      });
    } else if (action === 'supprimer') {
      modal.confirm({ title: `Supprimer ${ref} ?`, content: 'Le brouillon sera supprimé définitivement.', okText: 'Supprimer', okButtonProps: { danger: true }, cancelText: 'Annuler',
        onOk: () => serveur('supprimer', () => { setDemandes((ds) => ds.filter((x) => x.id !== id)); setPeekId(undefined); }, `${ref} supprimée.`) });
    } else {
      const libelles: Record<string, [string, string, string]> = { soumettre: ['Soumettre', 'Brouillon', 'En attente'], commander: ['Commander', 'Validée', 'Commandée'], receptionner: ['Réceptionner', 'Commandée', 'Réceptionnée'], retirer: ['Retirer', 'En attente', 'Brouillon'] };
      const [lib, de, vers] = libelles[action];
      serveur(action, () => majDemande(id, (x) => acte(Object.assign(x, { etat: a.vers, etape: a.vers === 'attente' ? 0 : x.etape }), { action: lib, de, vers })), `${ref} : ${de} → ${vers}.`);
    }
  };
  // Enregistrer une modification. La première sur DEM-003 rencontre une version plus récente (409) : rien n'est perdu.
  const champsEnregistres = (x: any, v: any) => Object.assign(x, { objet: v.objet, categorie: v.categorie, site: v.site, dateBesoin: v.dateBesoin, urgente: v.urgente, fournisseur: v.fournisseur, justification: v.justification,
    lignes: v.lignes.map(({ _cle, ...l }: any) => l), pieces: v.pieces.filter((p: any) => p.etat === 'fait').map((p: any) => ({ nom: p.nom, taille: p.taille })), montant: total(v) });
  // Action de masse, un enregistrement à la fois : le serveur peut en refuser un (ici, la troisième demande approuvée
  // a été retirée par son demandeur pendant le traitement). Rien n'est annoncé comme fait avant sa réponse.
  const echecMasse = useRef(false);
  const traiterUn = (id: string, action: string, motif: string | undefined, rang: number) => new Promise<{ ok: boolean; raison?: string }>((fin) => setTimeout(() => {
    const d = demandes.find((x) => x.id === id)!;
    const trace = (x: any, o: any) => { x._historique.push({ quand: new Date(Math.max(AUJOURDHUI.getTime(), ...x._historique.map((h: any) => +h.quand)) + 60000), qui: moi.nom, ...o }); x._version++; return x; };
    if (action === 'approuver' && rang === 2 && !echecMasse.current) {
      echecMasse.current = true;
      majDemande(id, (x) => trace(Object.assign(x, { etat: 'brouillon' }), { qui: x.demandeur, action: 'Retirer', de: 'En attente', vers: 'Brouillon' }));
      return fin({ ok: false, raison: `${d.demandeur} l’a retirée pendant le traitement : elle est revenue en brouillon, votre approbation n’a pas été enregistrée.` });
    }
    if (action === 'supprimer') setDemandes((ds) => ds.filter((x) => x.id !== id));
    else majDemande(id, (x) => {
      if (action === 'approuver') { trace(x, { action: `Approuver · ${CIRCUIT[x.etape].etape}` }); if (x.etape < 2) x.etape++; else { x.etat = 'validee'; trace(x, { qui: 'Système', action: 'Valider', de: 'En attente', vers: 'Validée' }); } return x; }
      if (action === 'refuser') return trace(Object.assign(x, { etat: 'refusee', motif }), { action: `Refuser · ${CIRCUIT[x.etape].etape}`, de: 'En attente', vers: 'Refusée', motif });
      const t: Record<string, [string, string, string, string]> = { soumettre: ['Soumettre', 'Brouillon', 'En attente', 'attente'], commander: ['Commander', 'Validée', 'Commandée', 'commandee'], receptionner: ['Réceptionner', 'Commandée', 'Réceptionnée', 'receptionnee'], retirer: ['Retirer', 'En attente', 'Brouillon', 'brouillon'] };
      const [lib, de, vers, etat] = t[action];
      return trace(Object.assign(x, { etat, etape: etat === 'attente' ? 0 : x.etape }), { action: lib, de, vers });
    });
    fin({ ok: true });
  }, 280));
  const enregistrer = () => {
    if (peekId === 'D3' && !conflitD3.current) {
      conflitD3.current = true;
      setEnCours('enregistrer');
      setTimeout(() => {
        setEnCours(undefined);
        // Version enregistrée entre-temps (depuis le téléphone de la demandeuse) : date du besoin et justification.
        const leur = { dateBesoin: new Date(2027, 0, 15), justification: 'Renouvellement annuel des licences de bureautique et de comptabilité ; échéance du contrat au 31/01/2027.' };
        majDemande('D3', (x) => { Object.assign(x, leur); x._historique.push({ quand: new Date(2026, 11, 18, 9, 41), qui: 'Fatou Sow', action: 'Modifier · depuis l’application mobile' }); x._version++; return x; });
        const repris: string[] = [];
        setSaisie((sx: any) => {
          const n = { ...sx, _initial: { ...sx._initial } };
          for (const [c, v] of Object.entries(leur)) if (!modifie(sx, c)) { n[c] = v; n._initial[c] = v; repris.push(c); } else n._initial[c] = v;
          return n;
        });
        setConflit({ qui: 'Vous l’avez enregistrée depuis l’application mobile', quand: new Date(2026, 11, 18, 9, 41), valeurs: leur, repris });
      }, 700);
      return;
    }
    serveur('enregistrer', () => { majDemande(peekId!, (x) => { const c = changementsDe(x, saisie); champsEnregistres(x, saisie); x._historique.push({ quand: new Date(Math.max(AUJOURDHUI.getTime(), ...x._historique.map((h: any) => +h.quand)) + 60000), qui: moi.nom, action: 'Modifier', ...c }); x._version++; return x; }); oublier(); }, 'Modifications enregistrées.');
  };
  const resoudre = (choix: Record<string, 'moi' | 'eux'>) => {
    const v = { ...saisie! };
    for (const [c, qui] of Object.entries(choix)) if (qui === 'eux') v[c] = conflit!.valeurs[c];
    setConflit(undefined);
    serveur('enregistrer', () => { majDemande(peekId!, (x) => { const c = changementsDe(x, v); champsEnregistres(x, v); x._historique.push({ quand: new Date(Math.max(AUJOURDHUI.getTime(), ...x._historique.map((h: any) => +h.quand)) + 60000), qui: moi.nom, action: 'Modifier', ...c }); x._version++; return x; }); oublier(); }, 'Modifications enregistrées.');
  };
  const abandonner = () => { oublier(); message.info('Votre saisie est abandonnée ; la fiche affiche la version enregistrée.'); };

  // Création. Le brouillon n'existe qu'après la réponse du serveur ; la soumission peut être refusée par une règle du modèle.
  const nouvelle = () => garder(() => { setEcran('demandes'); setPeekId(undefined); setMode('liste'); setSaisie(commencer(saisieVide(moi), true)); setCreation('centre'); });
  const creer = (soumettre: boolean) => {
    const v = saisie!;
    setEnCours(soumettre ? 'soumettre' : creation === 'centre' ? 'enregistrer' : 'brouillon');
    setTimeout(() => {
      setEnCours(undefined);
      if (soumettre && v.categorie === 'Mobilier' && total(v) > 2000000) {
        setErreursServeur({ lignes: `Le total (${f.montant(total(v))}) dépasse le plafond de ${f.montant(2000000)} fixé pour le mobilier. Réduisez les lignes ou scindez la demande.` });
        return;
      }
      const n = Math.max(...demandes.map((d) => Number(d.id.slice(1)))) + 1;
      const t0 = new Date(AUJOURDHUI.getTime() + 2 * 60000);
      const d: any = { id: 'D' + n, reference: 'DEM-' + String(n).padStart(3, '0'), etat: soumettre ? 'attente' : 'brouillon', etape: soumettre ? 0 : undefined, demandeur: moi.nom, dateDemande: AUJOURDHUI, _version: 1,
        _historique: [{ quand: t0, qui: moi.nom, action: 'Créer', vers: 'Brouillon' }, ...(soumettre ? [{ quand: t0, qui: moi.nom, action: 'Soumettre', de: 'Brouillon', vers: 'En attente' }] : [])] };
      champsEnregistres(d, { lignes: [], pieces: [], ...v });
      setDemandes((ds) => [d, ...ds]);
      const depuis = creation;
      oublier();
      setPeekId(d.id);
      setMode(depuis === 'page' ? 'page' : 'liste');
      if (depuis === 'page') { origine.current = 'liste'; requestAnimationFrame(() => defilement.current?.scrollTo({ top: 0 })); }
      message.success(soumettre ? `${d.reference} soumise : elle attend la décision du chef de service.` : `${d.reference} créée en brouillon.`);
    }, 700);
  };

  const vues = (cle: string) => entite.vues.find((v) => v.cle === cle)?.libelle ?? (cle.startsWith('perso:') ? 'Vue personnelle' : entite.pluriel);
  const taches = demandes.filter((d) => aTraiterPar(d) === moi.nom && d.demandeur !== moi.nom).length;
  const position = peekId ? ordre.indexOf(peekId) : -1;

  const fiche = enregistrement && (simuler === 'chargement' ? <SqueletteFiche /> :
    <RecordDetail entite={entite} r={enregistrement} moi={moi} agir={(a) => agir(enregistrement.id, a)} enCours={enCours} saisie={saisie} setSaisie={setSaisie} enregistrer={enregistrer} annuler={() => garder(() => {})} pleinePage={() => aller('page')} conflit={conflit} resoudre={resoudre} abandonner={abandonner} conteneur={mode === 'page' ? 'page' : mode === 'liste' ? 'peek' : mode} />
  );

  const replie = menuReplie || format === 'tablette';
  const menuItems = [
    { type: 'group' as const, label: replie ? null : 'Achats', children: [
      { key: 'demandes', icon: <FileTextOutlined />, label: 'Demandes d’achat' },
      { key: 'commandes', icon: <ShoppingCartOutlined />, label: 'Commandes' },
      { key: 'receptions', icon: <InboxOutlined />, label: 'Réceptions' },
    ] },
    { type: 'group' as const, label: replie ? null : 'Référentiels', children: [
      { key: 'fournisseurs', icon: <ShopOutlined />, label: 'Fournisseurs' },
      { key: 'categories', icon: <TagsOutlined />, label: 'Catégories' },
    ] },
    { type: 'group' as const, label: replie ? null : 'Pilotage', children: [{ key: 'pilotage', icon: <BarChartOutlined />, label: 'Tableau de bord' }] },
    { type: 'group' as const, label: replie ? null : 'Maquette', children: [{ key: 'direction', icon: <BgColorsOutlined />, label: 'Direction visuelle' }, { key: 'suivi', icon: <ApartmentOutlined />, label: 'Suivi des approbations' }] },
  ];

  const menuPersonne = {
    items: [
      { key: 'id', label: <div className="df-menu-personne"><b>{moi.nom}</b><span className="df-discret">{moi.role}</span></div>, disabled: true },
      { type: 'divider' as const },
      { key: 'theme', label: <div className="df-pop-ligne" onClick={(e) => e.stopPropagation()}><span>Thème</span><Segmented size="small" value={p.themeChoisi} onChange={p.setThemeChoisi} options={[{ value: 'clair', label: 'Clair' }, { value: 'sombre', label: 'Sombre' }, { value: 'systeme', label: 'Système' }]} /></div> },
      { key: 'densite', label: <div className="df-pop-ligne" onClick={(e) => e.stopPropagation()}><span>Densité</span><Segmented size="small" value={p.densite} onChange={p.setDensite} options={[{ value: 'compacte', label: 'Compacte' }, { value: 'confortable', label: 'Confortable' }]} /></div> },
      { type: 'divider' as const },
      { key: 'sortir', icon: <LogoutOutlined />, label: 'Se déconnecter' },
    ],
  };

  return (
    <div className={`df-racine df-format-${format}`}>
      <div className="df-barre-maquette" role="region" aria-label="Réglages de la maquette">
        <span className="df-barre-maquette-titre">Maquette UX-RT</span>
        <label>Persona <Select size="small" variant="borderless" value={p.personaCle} onChange={(v) => { garder(() => { p.setPersonaCle(v); setPeekId(undefined); setMode('liste'); }); }} options={PERSONAS.map((x) => ({ value: x.cle, label: `${x.nom} · ${x.role}` }))} popupMatchSelectWidth={false} /></label>
        <label>Thème <Segmented size="small" value={p.themeChoisi} onChange={p.setThemeChoisi} options={[{ value: 'clair', label: 'Clair' }, { value: 'sombre', label: 'Sombre' }, { value: 'systeme', label: 'Système' }]} /></label>
        <label>Densité <Segmented size="small" value={p.densite} onChange={p.setDensite} options={[{ value: 'compacte', label: 'Compacte' }, { value: 'confortable', label: 'Confortable' }]} /></label>
        <label>État <Select size="small" variant="borderless" value={simuler} onChange={(v) => garder(() => { setSimuler(v); setPeekId(v === 'chargement' ? peekId : undefined); setMode('liste'); })} options={SIMULATIONS} popupMatchSelectWidth={false} /></label>
        <label>Organisation <Segmented size="small" value={p.organisationCle} onChange={p.setOrganisationCle} options={[{ value: 'standard', label: 'Standard' }, { value: 'bceao', label: 'BCEAO' }]} /></label>
        <Tooltip title={p.organisationCle !== 'standard' ? 'Accent fixé par le thème d’organisation' : undefined}>
          <label>Projet <Segmented size="small" disabled={p.organisationCle !== 'standard'} value={p.accentCle} onChange={p.setAccentCle} options={[{ value: 'bleu', label: 'Bleu' }, { value: 'vert', label: 'Vert' }]} /></label>
        </Tooltip>
      </div>
      <Layout className="df-app">
        {format !== 'telephone' && <Layout.Sider className="df-menu" width={232} collapsedWidth={56} collapsed={menuReplie || format === 'tablette'} trigger={null} theme={p.theme === 'sombre' ? 'dark' : 'light'}>
          <div className="df-marque">
            <span className="df-logo" aria-hidden>{p.accentCle === 'bleu' ? 'A' : 'A'}</span>
            {!replie && <span className="df-marque-nom">Achats</span>}
          </div>
          <Menu mode="inline" selectedKeys={[ecran === 'demandes' && mode === 'split' && etat.vue === 'atraiter' ? 'atraiter' : ecran]} items={menuItems} inlineCollapsed={replie}
            onClick={({ key }) => { if (key === 'atraiter') ouvrirSplit('atraiter'); else if (['demandes', 'fournisseurs', 'direction', 'suivi'].includes(key)) garder(() => { setEcran(key as Ecran); setPeekId(undefined); setMode('liste'); setChargement(key !== 'direction' && key !== 'suivi'); }); else message.info('Écran hors du périmètre de cette maquette.'); }} />
          {format === 'bureau' && <Button type="text" className="df-replier" icon={menuReplie ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />} onClick={() => setMenuReplie(!menuReplie)} aria-label={menuReplie ? 'Déplier le menu' : 'Replier le menu'}>{!menuReplie && 'Replier'}</Button>}
        </Layout.Sider>}
        {format === 'telephone' && (
          <Drawer className="df-menu-mobile" open={menuMobile} onClose={() => setMenuMobile(false)} placement="left" size={280} title={<span className="df-marque"><span className="df-logo" aria-hidden>A</span><span className="df-marque-nom">Achats</span></span>} styles={{ body: { padding: 0 } }}>
            <Menu mode="inline" selectedKeys={[ecran]} items={menuItems}
              onClick={({ key }) => { setMenuMobile(false); if (key === 'atraiter') ouvrirSplit('atraiter'); else if (['demandes', 'fournisseurs', 'direction', 'suivi'].includes(key)) garder(() => { setEcran(key as Ecran); setPeekId(undefined); setMode('liste'); }); else message.info('Écran hors du périmètre de cette maquette.'); }} />
          </Drawer>
        )}
        <Layout>
          <Layout.Header className="df-entete">
            {format === 'telephone' && <Button type="text" icon={<MenuOutlined />} aria-label="Ouvrir le menu" onClick={() => setMenuMobile(true)} />}
            <Breadcrumb items={creation === 'page' ? [{ title: 'Achats' }, { title: <a onClick={() => garder(() => {})}>{DEMANDE.pluriel}</a> }, { title: 'Nouvelle demande' }] : ecran === 'direction' ? [{ title: 'Maquette' }, { title: 'Direction visuelle' }] : ecran === 'suivi' ? [{ title: 'Maquette' }, { title: 'Suivi des approbations' }] : ecran === 'taches' ? [{ title: 'Mes tâches' }] : [
              { title: ecran === 'fournisseurs' ? 'Référentiels' : 'Achats' },
              ...(mode === 'split' || (mode === 'page' && origine.current === 'split') ? [{ title: entite.pluriel }] : []),
              mode === 'page' && enregistrement ? { title: <a onClick={retourListe}>{origine.current === 'split' ? vues(etat.vue) : entite.pluriel}</a> } : { title: mode === 'split' ? vues(etat.vue) : entite.pluriel },
              ...(mode === 'page' && enregistrement ? [{ title: enregistrement[entite.reference!] }] : []),
            ]} />
            <span className="df-espace" />
            <button className="df-recherche-globale" onClick={() => message.info('Palette de commandes : cible future (lot L5-3).')}>
              <SearchOutlined /> <span>Rechercher ou aller à…</span> <Touche>Ctrl</Touche><Touche>K</Touche> <Nouveau />
            </button>
            <Tooltip title="Mes tâches"><Badge count={taches} size="small" offset={[-4, 4]}><Button type="text" icon={<CheckSquareOutlined />} aria-label={`Mes tâches : ${taches}`} onClick={() => garder(() => { setEcran('taches'); setPeekId(undefined); setMode('liste'); })}>{taches > 0 && format !== 'telephone' ? 'Mes tâches' : ''}</Button></Badge></Tooltip>
            <Tooltip title="Notifications"><Badge dot><Button type="text" icon={<BellOutlined />} aria-label="Notifications, 1 nouvelle" /></Badge></Tooltip>
            <Dropdown menu={menuPersonne} trigger={['click']} placement="bottomRight"><button className="df-bouton-personne" aria-label={`Menu de ${moi.nom}`}><Personne nom={moi.nom} taille={24} /></button></Dropdown>
          </Layout.Header>
          <div className="df-zone" ref={zone}>
            <div className={`df-defilement${mode === 'split' && ecran === 'demandes' ? ' df-sans-defilement' : ''}`} ref={defilement}>
              {simuler === 'refuse' && ecran === 'demandes' ? (
                <div className="df-page-fiche">
                  <EtatErreur type="refuse" quoi="DEM-001" retour={() => setSimuler('normal')} />
                </div>
              ) : creation === 'page' && saisie ? (
                <div className="df-page-fiche">
                  <div className="df-retour">
                    <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => garder(() => {})}>{DEMANDE.pluriel}</Button>
                  </div>
                  <article className="df-fiche df-fiche-page">
                    <header className="df-fiche-entete">
                      <div className="df-fiche-surtitre"><span className="df-reference">Nouvelle demande</span><span className="df-etat df-ton-neutre">Pas encore enregistrée</span></div>
                      <h2 className="df-fiche-titre">{saisie.objet?.trim() || 'Demande d’achat sans objet'}</h2>
                    </header>
                    <div className="df-fiche-colonnes">
                      <div className="df-fiche-principale">
                        <FormulaireLong mode="creation" s={saisie} setSaisie={setSaisie} enCours={enCours} enregistrer={creer} annuler={() => garder(() => {})} erreursServeur={erreursServeur} effacerServeur={() => Object.keys(erreursServeur).length && setErreursServeur({})} />
                      </div>
                      <aside className="df-fiche-suivi">
                        <section><h3 className="df-h3">Après la soumission</h3>
                          <ol className="df-circuit-a-venir">{CIRCUIT.map((c) => <li key={c.etape}><b>{c.etape}</b><Personne nom={c.qui} taille={18} discret /></li>)}</ol>
                          <p className="df-discret">Vous serez prévenue à chaque décision. Tant qu’elle est en attente, vous pouvez retirer la demande.</p>
                        </section>
                      </aside>
                    </div>
                  </article>
                </div>
              ) : ecran === 'direction' ? <Direction /> : ecran === 'suivi' ? <GalerieSuivi casInitial={p.params.get('cas') ?? undefined} /> : ecran === 'taches' ? (
                <MesTaches demandes={demandes} moi={moi} entite={DEMANDE} ouvrir={(id) => { const d = demandes.find((x) => x.id === id); ouvrirSplit(aTraiterPar(d) === moi.nom ? 'atraiter' : 'miennes', id); }} traiterALaSuite={() => ouvrirSplit('atraiter', demandes.filter((d) => aTraiterPar(d) === moi.nom && d.demandeur !== moi.nom).sort((a, b) => b.dateDemande - a.dateDemande)[0]?.id)} />
              ) : mode === 'split' ? (
                <Splitter className="df-split" onResize={(t) => setTailleSplit(t[0])}>
                  <Splitter.Panel size={tailleSplit} min={300} max="60%">
                    <ListeCompacte entite={entite} lignes={appliquer(entite, lignes, etat, moi)} activeId={peekId} ouvrir={ouvrir} titre={vues(etat.vue)}
                      vues={entite.vues.filter((v) => !v.pour || v.pour.includes(moi.cle)).map((v) => ({ cle: v.cle, libelle: v.libelle, compte: appliquer(entite, lignes, { ...etat, vue: v.cle, filtres: [], recherche: '' }, moi).length }))}
                      vue={etat.vue} setVue={(vue) => majEtat({ vue })} recherche={etat.recherche} setRecherche={(recherche) => majEtat({ recherche })} />
                  </Splitter.Panel>
                  <Splitter.Panel>
                    <div className="df-split-fiche">
                      {enregistrement ? (
                        <>
                          <div className="df-peek-barre df-split-barre">
                            <Tooltip title={<>Précédente <Touche>K</Touche></>}><Button size="small" type="text" icon={<UpOutlined />} disabled={position <= 0} onClick={() => voisin(-1)} aria-label="Précédente" /></Tooltip>
                            <Tooltip title={<>Suivante <Touche>J</Touche></>}><Button size="small" type="text" icon={<DownOutlined />} disabled={position < 0 || position >= ordre.length - 1} onClick={() => voisin(1)} aria-label="Suivante" /></Tooltip>
                            <span className="df-discret df-peek-position">{position >= 0 ? `${f.nombre(position + 1)} sur ${f.nombre(ordre.length)}` : 'Hors de la vue en cours'}</span>
                            <span className="df-espace" />
                            <SelecteurConteneur actuel="split" choisir={(c) => aller(c)} />
                            <Tooltip title={<>Fermer la fiche <Touche>Échap</Touche></>}><Button size="small" type="text" icon={<CloseOutlined />} aria-label="Fermer la fiche" onClick={fermer} /></Tooltip>
                          </div>
                          {fiche}
                        </>
                      ) : <ChoisirADroite entite={entite} nombre={ordre.length} premier={() => setPeekId(ordre[0])} />}
                    </div>
                  </Splitter.Panel>
                </Splitter>
              ) : mode === 'page' && enregistrement ? (
                <div className="df-page-fiche">
                  <div className="df-retour">
                    <Button type="text" icon={<ArrowLeftOutlined />} onClick={retourListe}>{origine.current === 'split' ? `Retour à « ${vues(etat.vue)} »` : entite.pluriel}</Button>
                    <span className="df-espace" />
                    <SelecteurConteneur actuel="page" choisir={(c) => aller(c)} />
                    <span className="df-separateur-v" />
                    <span className="df-discret">{position >= 0 ? `${f.nombre(position + 1)} sur ${f.pluriel(ordre.length, entite.unite)}` : 'Hors de la vue en cours'}</span>
                    <Button type="text" icon={<UpOutlined />} disabled={position <= 0} onClick={() => voisin(-1)} aria-label="Précédente" />
                    <Button type="text" icon={<DownOutlined />} disabled={position < 0 || position >= ordre.length - 1} onClick={() => voisin(1)} aria-label="Suivante" />
                  </div>
                  {fiche}
                </div>
              ) : (
                <DataGrid entite={entite} lignes={lignes} moi={moi} etat={etat} majEtat={majEtat} activeId={peekId} ouvrir={ouvrir} pleinePage={pleinePage}
                  autreConteneur={(id, c) => (id === peekId ? aller(c, id) : garder(() => aller(c, id)))}
                  agir={agir} densite={p.densite} setDensite={p.setDensite} chargement={chargement} actualisation={actualisation}
                  traiterALaSuite={ecran === 'demandes' ? () => ouvrirSplit('atraiter', lignes.filter((d: any) => aTraiterPar(d) === moi.nom && d.demandeur !== moi.nom).sort((a: any, b: any) => b.dateDemande - a.dateDemande)[0]?.id) : undefined}
                  creer={ecran === 'demandes' ? nouvelle : () => message.info('Création d’un fournisseur : hors du périmètre de cette maquette.')} conteneur={() => defilement.current!} traiterUn={traiterUn} key={cleEtat} format={format}
                  erreur={erreurListe ? <EtatErreur type="reseau" quoi={`les ${entite.pluriel.toLowerCase()}`} reessayer={reessayerListe} enCours={relance} /> : undefined}
                  bandeau={simuler === 'partiel' && ecran === 'demandes' ? <BandeauPartiel texte="L’annuaire ne répond pas : les demandeurs ne s’affichent pas. Les autres informations sont à jour." reessayer={() => { setSimuler('normal'); }} /> : undefined}
                  indisponibles={simuler === 'partiel' && ecran === 'demandes' ? ['demandeur'] : []} />
              )}
            </div>
            <Drawer
              className="df-peek"
              open={mode === 'liste' && !!enregistrement && ecran !== 'direction' && ecran !== 'suivi' && !etroit}
              mask={false}
              getContainer={() => zone.current!}
              rootStyle={{ position: 'absolute' }}
              placement="right"
              size={largeurPeek}
              resizable={{ onResize: (s) => setLargeurPeek(s), onResizeEnd: () => { try { localStorage.setItem('df-largeur-peek', String(largeurPeek)); } catch {} } }}
              closable={false}
              focusable={{ trap: false }}
              keyboard={false}
              styles={{ header: { padding: '8px 12px' }, body: { padding: 0 } }}
              title={enregistrement && (
                <div className="df-peek-barre">
                  <Tooltip title={<>Précédente <Touche>K</Touche></>}><Button size="small" type="text" icon={<UpOutlined />} disabled={position <= 0} onClick={() => voisin(-1)} aria-label="Précédente" /></Tooltip>
                  <Tooltip title={<>Suivante <Touche>J</Touche></>}><Button size="small" type="text" icon={<DownOutlined />} disabled={position < 0 || position >= ordre.length - 1} onClick={() => voisin(1)} aria-label="Suivante" /></Tooltip>
                  <span className="df-discret df-peek-position">{position >= 0 ? `${f.nombre(position + 1)} sur ${f.nombre(ordre.length)}` : 'Hors de la vue en cours'}</span>
                  <span className="df-espace" />
                  <SelecteurConteneur actuel="peek" choisir={(c) => aller(c)} />
                  <Tooltip title={<>Fermer <Touche>Échap</Touche></>}><Button size="small" type="text" icon={<CloseOutlined />} aria-label="Fermer le panneau" onClick={fermer} /></Tooltip>
                </div>
              )}
            >
              {mode === 'liste' && fiche}
            </Drawer>
            <Modal className="df-centre" open={mode === 'centre' && !!enregistrement} width={760} centered footer={null} closable={false}
              onCancel={() => garder(() => { setMode('liste'); setPeekId(undefined); })} destroyOnHidden
              title={enregistrement && (
                <div className="df-peek-barre">
                  <span className="df-discret df-peek-position">{entite.libelle}</span>
                  <span className="df-espace" />
                  <SelecteurConteneur actuel="centre" choisir={(c) => aller(c)} />
                  <Tooltip title={<>Fermer <Touche>Échap</Touche></>}><Button size="small" type="text" icon={<CloseOutlined />} aria-label="Fermer" onClick={() => garder(() => { setMode('liste'); setPeekId(undefined); })} /></Tooltip>
                </div>
              )}>
              {mode === 'centre' && fiche}
            </Modal>
            <Modal className="df-centre" open={creation === 'centre'} width={560} centered footer={null} closable={false} onCancel={() => garder(() => {})} destroyOnHidden
              title={<div className="df-peek-barre"><span className="df-centre-titre">Nouvelle demande d’achat</span><span className="df-espace" /><Tooltip title={<>Fermer <Touche>Échap</Touche></>}><Button size="small" type="text" icon={<CloseOutlined />} aria-label="Fermer" onClick={() => garder(() => {})} /></Tooltip></div>}>
              {creation === 'centre' && saisie && <FormulaireCourt mode="creation" s={saisie} setSaisie={setSaisie} enCours={enCours} valider={() => creer(false)} annuler={() => garder(() => {})} pleinePage={() => { setCreation('page'); defilement.current?.scrollTo({ top: 0 }); }} />}
            </Modal>
          </div>
        </Layout>
      </Layout>
    </div>
  );
}

function MotifRefus({ onChange }: { onChange: (v: string) => void }) {
  const [v, setV] = useState('');
  const [touche, setTouche] = useState(false);
  return (
    <div>
      <p style={{ margin: '0 0 8px' }}>Le motif est obligatoire : il sera transmis au demandeur et tracé dans l’historique.</p>
      <Input.TextArea autoFocus status={touche && !v.trim() ? 'error' : undefined} placeholder="Motif du refus" autoSize={{ minRows: 3 }} value={v} onBlur={() => setTouche(true)} onChange={(e) => { setV(e.target.value); onChange(e.target.value); }} aria-required />
      {touche && !v.trim() && <div className="df-erreur-champ">Indiquez le motif du refus.</div>}
    </div>
  );
}
