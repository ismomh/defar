// DataGrid générique : en-tête de page, vues, barre d'outils, pastilles de filtres, tableau, menu de ligne.
import { useEffect, useMemo, useRef, useState } from 'react';
import { App as AntApp, Button, Checkbox, Drawer, Dropdown, Input, Modal, Pagination, Popover, Progress, Segmented, Select, Skeleton, Table, Tabs, Tooltip } from 'antd';
import { MoreOutlined, PlusOutlined, SearchOutlined, SortAscendingOutlined, SlidersOutlined, ExportOutlined, PrinterOutlined, ArrowUpOutlined, ArrowDownOutlined, ExpandOutlined, LinkOutlined, LayoutOutlined, ThunderboltFilled, BorderOuterOutlined, ColumnWidthOutlined, HolderOutlined, ReloadOutlined, InboxOutlined, UserOutlined, DownOutlined, RightOutlined, CloseOutlined, CheckOutlined, SaveOutlined, UpOutlined, FilterOutlined, WarningOutlined } from '@ant-design/icons';
import type { Entite } from '../modele';
import { BoutonFiltrer, FilterChip, PastilleAvance, filtreParDefaut, nouvelId, phraseGroupe, satisfait, satisfaitGroupe, type Filtre, type Groupe } from './filtres';
import { Nouveau, Personne, StatusBadge, Touche, Valeur } from './petits';
import { actionsPermises, type Persona } from '../donnees';
import * as f from '../format';

export interface EtatListe {
  vue: string;
  recherche: string;
  filtres: Filtre[];
  tri: { cle: string; sens: 'asc' | 'desc' }[];
  page: number;
  colonnes: string[];
  ouvrirFiltre?: number;
  avance?: Groupe;           // filtre avancé ET / OU, combiné en « et » avec les pastilles
  ouvrirAvance?: boolean;
  groupe?: string;           // regroupement par un attribut
  base?: string;             // vue de l'analyste sur laquelle repose une vue personnelle
}

// Vue personnelle : réglages enregistrés par la personne, jamais partagés (le partage passe par l'analyste).
export interface VuePerso { id: string; nom: string; base: string; filtres: Filtre[]; avance?: Groupe; tri: EtatListe['tri']; colonnes: string[]; groupe?: string }
const REGLAGES = ['filtres', 'avance', 'tri', 'colonnes', 'groupe'] as const;
const empreinte = (e: any) => JSON.stringify(REGLAGES.map((k) => (k === 'filtres' ? (e.filtres ?? []).map(({ id, ...x }: any) => x) : e[k] ?? null)));

export const TAILLE_PAGE = 50;

export function etatInitial(entite: Entite, vue: string): EtatListe {
  return { vue, recherche: '', filtres: [], tri: [{ cle: entite.attributs.find((a) => a.type === 'date')?.cle ?? entite.titre, sens: 'desc' }], page: 1, colonnes: entite.attributs.filter((a) => a.colonne).map((a) => a.cle) };
}

export function appliquer(entite: Entite, lignes: any[], e: EtatListe, moi: Persona) {
  const vue = entite.vues.find((v) => v.cle === (e.base ?? e.vue)) ?? entite.vues[0];
  let r = lignes.filter((x) => vue.filtre(x, moi.nom));
  if (e.recherche) {
    const q = e.recherche.toLowerCase();
    r = r.filter((x) => [x[entite.titre], entite.reference && x[entite.reference]].some((v) => String(v ?? '').toLowerCase().includes(q)));
  }
  for (const fl of e.filtres) {
    const a = entite.attributs.find((x) => x.cle === fl.cle)!;
    r = r.filter((x) => satisfait(x, fl, a));
  }
  if (e.avance) r = r.filter((x) => satisfaitGroupe(x, e.avance!, entite));
  if (e.tri.length) {
    r = [...r].sort((x, y) => {
      for (const t of e.tri) {
        const a = x[t.cle], b = y[t.cle];
        const c = a instanceof Date ? a.getTime() - b.getTime() : typeof a === 'number' ? a - b : String(a ?? '').localeCompare(String(b ?? ''), 'fr');
        if (c) return t.sens === 'asc' ? c : -c;
      }
      return 0;
    });
  }
  return r;
}

interface Props {
  entite: Entite;
  lignes: any[];
  moi: Persona;
  etat: EtatListe;
  majEtat: (e: Partial<EtatListe>) => void;
  activeId?: string;
  ouvrir: (id: string) => void;
  pleinePage: (id: string) => void;
  autreConteneur: (id: string, c: 'centre' | 'split') => void;
  splitView?: (id: string) => void;
  agir: (id: string, action: string) => void;
  densite: string;
  setDensite: (d: any) => void;
  chargement: boolean;
  actualisation: boolean;
  conteneur: () => HTMLElement;
  creer?: () => void;
  // Actions de masse : une requête par enregistrement, le serveur juge chacune.
  traiterUn?: (id: string, action: string, motif: string | undefined, rang: number) => Promise<{ ok: boolean; raison?: string }>;
  traiterALaSuite?: () => void;  // vue « À traiter » : ouvrir la première en vue partagée
  format?: 'bureau' | 'tablette' | 'telephone';
  erreur?: any;                 // état d'erreur rendu à la place du tableau
  bandeau?: any;                // bandeau d'affichage partiel
  indisponibles?: string[];     // attributs que le serveur n'a pas pu fournir
}

export function DataGrid(p: Props) {
  const { entite, etat, majEtat, moi } = p;
  const resultat = useMemo(() => appliquer(entite, p.lignes, etat, moi), [entite, p.lignes, etat, moi]);
  const total = resultat.length;
  const page = resultat.slice((etat.page - 1) * TAILLE_PAGE, etat.page * TAILLE_PAGE);
  const vues = entite.vues.filter((v) => !v.pour || v.pour.includes(moi.cle));
  const compteVue = (cle: string) => appliquer(entite, p.lignes, { ...etat, vue: cle, base: undefined, avance: undefined, filtres: [], recherche: '' }, moi).length;
  const [menuContexte, setMenuContexte] = useState<{ x: number; y: number; id: string } | null>(null);
  const [recherche, setRecherche] = useState(etat.recherche);
  const idFiltre = useRef(100);
  const { modal, message } = AntApp.useApp();

  // ---- Vues personnelles (gardées dans le navigateur pour la maquette ; par le serveur dans le runtime)
  const cleVues = `df-vues-perso:${moi.cle}:${entite.cle}`;
  const relire = (k: string, v: any) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v) : v);
  const [vuesPerso, setVuesPerso] = useState<VuePerso[]>(() => { try { return JSON.parse(localStorage.getItem(cleVues) || '[]', relire); } catch { return []; } });
  const garderVues = (v: VuePerso[]) => { setVuesPerso(v); try { localStorage.setItem(cleVues, JSON.stringify(v)); } catch {} };
  const persoActive = vuesPerso.find((v) => 'perso:' + v.id === etat.vue);
  const reference: any = persoActive ?? etatInitial(entite, etat.vue);
  const modifiee = empreinte(etat) !== empreinte(reference);
  const choisirVue = (cle: string) => {
    const v = vuesPerso.find((x) => 'perso:' + x.id === cle);
    if (v) majEtat({ vue: cle, base: v.base, filtres: v.filtres.map((x) => ({ ...x, id: nouvelId() })), avance: v.avance, tri: v.tri, colonnes: v.colonnes, groupe: v.groupe, page: 1, ouvrirFiltre: undefined });
    else if (etat.vue.startsWith('perso:')) majEtat({ ...etatInitial(entite, cle), recherche: etat.recherche, avance: undefined, groupe: undefined, base: undefined });
    else majEtat({ vue: cle, page: 1 });
    setSelection(new Set());
  };
  const reglages = () => ({ base: etat.base ?? etat.vue, filtres: etat.filtres, avance: etat.avance, tri: etat.tri, colonnes: etat.colonnes, groupe: etat.groupe });
  const demanderNom = (titre: string, initial: string, ok: string, suite: (nom: string) => void) => {
    let nom = initial;
    const pris = (n: string) => vuesPerso.some((v) => v.nom.toLowerCase() === n.trim().toLowerCase() && v.nom !== initial) || vues.some((v) => v.libelle.toLowerCase() === n.trim().toLowerCase());
    const m = modal.confirm({
      title: titre, icon: null, okText: ok, cancelText: 'Annuler', okButtonProps: { disabled: !initial.trim() },
      content: <NomDeVue initial={initial} pris={pris} onChange={(v) => { nom = v; m.update({ okButtonProps: { disabled: !v.trim() || pris(v) } }); }} base={vues.find((v) => v.cle === (etat.base ?? etat.vue))?.libelle} />,
      onOk: () => suite(nom.trim()),
    });
  };
  const enregistrerNouvelle = () => demanderNom('Enregistrer comme vue personnelle', '', 'Enregistrer', (nom) => {
    const v: VuePerso = { id: String(Date.now()), nom, ...reglages() };
    garderVues([...vuesPerso, v]);
    majEtat({ vue: 'perso:' + v.id, base: v.base });
    message.success(`Vue « ${nom} » enregistrée. Elle n’est visible que par vous.`);
  });
  const mettreAJour = () => { garderVues(vuesPerso.map((v) => (v.id === persoActive!.id ? { ...v, ...reglages() } : v))); message.success(`Vue « ${persoActive!.nom} » mise à jour.`); };
  const retablir = () => (persoActive ? choisirVue(etat.vue) : majEtat({ ...etatInitial(entite, etat.vue), recherche: etat.recherche, avance: undefined, groupe: undefined }));
  const renommer = () => demanderNom('Renommer la vue', persoActive!.nom, 'Renommer', (nom) => garderVues(vuesPerso.map((v) => (v.id === persoActive!.id ? { ...v, nom } : v))));
  const supprimerVue = () => modal.confirm({ title: `Supprimer la vue « ${persoActive!.nom} » ?`, content: 'Seuls vos réglages enregistrés disparaissent ; aucune donnée n’est supprimée.', okText: 'Supprimer', okButtonProps: { danger: true }, cancelText: 'Annuler',
    onOk: () => { const base = persoActive!.base; garderVues(vuesPerso.filter((v) => v.id !== persoActive!.id)); majEtat({ ...etatInitial(entite, base), avance: undefined, groupe: undefined, base: undefined }); } });

  // ---- Sélection multiple
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const dernier = useRef<string | null>(null);
  const choisis = useMemo(() => resultat.filter((r: any) => selection.has(r.id)), [resultat, selection]);
  const [masse, setMasse] = useState<null | { libelle: string; fait: number; total: number }>(null);
  const [replies, setReplies] = useState<Set<string>>(new Set());
  const [plus, setPlus] = useState<Record<string, number>>({});
  const [ouvrirAv, setOuvrirAv] = useState(0);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !selection.size || p.activeId || masse) return;
      if ((e.target as HTMLElement).closest('input, textarea, .ant-select, .ant-modal, .ant-popover')) return;
      e.preventDefault(); setSelection(new Set());
    };
    addEventListener('keydown', touche);
    return () => removeEventListener('keydown', touche);
  });

  useEffect(() => { const t = setTimeout(() => recherche !== etat.recherche && majEtat({ recherche, page: 1 }), 250); return () => clearTimeout(t); }, [recherche]);

  const attr = (cle: string) => entite.attributs.find((a) => a.cle === cle)!;
  const peutCreer = moi.cle !== 'moussa' && !!entite.creer;

  const itemsMenuLigne = (r: any) => {
    const actions = entite.etats ? actionsPermises(r, moi) : [];
    return [
      { key: 'ouvrir', label: 'Ouvrir dans le panneau', icon: <LayoutOutlined />, extra: 'Entrée' },
      { key: 'centre', label: 'Ouvrir au centre', icon: <BorderOuterOutlined /> },
      { key: 'split', label: 'Ouvrir en Split View', icon: <ColumnWidthOutlined /> },
      { key: 'page', label: 'Ouvrir en pleine page', icon: <ExpandOutlined /> },
      { key: 'lien', label: 'Copier le lien', icon: <LinkOutlined /> },
      ...(actions.length ? [{ type: 'divider' as const }] : []),
      ...actions.map((a) => ({
        key: 'action:' + a.cle,
        danger: a.danger,
        disabled: !!a.refusee,
        label: a.refusee ? <Tooltip title={a.refusee} placement="left"><span>{a.libelle}</span></Tooltip> : a.libelle + (a.motifObligatoire ? '…' : ''),
      })),
    ];
  };
  const cliqueMenu = (r: any, key: string) => {
    setMenuContexte(null);
    if (key === 'ouvrir') p.ouvrir(r.id);
    else if (key === 'page') p.pleinePage(r.id);
    else if (key === 'centre' || key === 'split') p.autreConteneur(r.id, key);
    else if (key === 'lien') navigator.clipboard?.writeText(`${location.origin}/achats/${entite.cle}s/${r[entite.reference!]}`).catch(() => {});
    else if (key.startsWith('action:')) p.agir(r.id, key.slice(7));
  };

  // ---- Regroupement : en-têtes de groupe repliables, dix lignes puis « Afficher plus » par groupe.
  const attrGroupe = etat.groupe ? attr(etat.groupe) : undefined;
  const libelleGroupe = (g: any) => {
    if (!attrGroupe) return null;
    if (g === '' || g === undefined) return <span className="df-vide">Non renseigné</span>;
    if (attrGroupe.type === 'etat') return <StatusBadge entite={entite} valeur={g} />;
    if (attrGroupe.type === 'personne') return <Personne nom={g} taille={18} />;
    if (attrGroupe.type === 'booleen') return <span>{attrGroupe.libelle} : {g === 'true' ? 'oui' : 'non'}</span>;
    return <b>{g}</b>;
  };
  const valeurGroupe = (r: any) => (attrGroupe!.type === 'booleen' ? String(!!r[attrGroupe!.cle]) : r[attrGroupe!.cle] ?? '');
  let donnees: any[] = page;
  if (attrGroupe) {
    const valeurs = attrGroupe.type === 'etat' ? entite.etats!.map((e) => e.cle) : [...new Set(resultat.map(valeurGroupe))].sort((a: any, b: any) => (a === '' ? 1 : b === '' ? -1 : String(a).localeCompare(String(b), 'fr')));
    donnees = [];
    for (const g of valeurs) {
      const membres = resultat.filter((r: any) => valeurGroupe(r) === g);
      if (!membres.length) continue;
      donnees.push({ id: 'g:' + g, _groupe: g, _membres: membres });
      if (replies.has(g)) continue;
      const n = plus[g] ?? 10;
      donnees.push(...membres.slice(0, n));
      if (membres.length > n) donnees.push({ id: 'p:' + g, _plus: g, _reste: membres.length - n });
    }
  }
  const lignesVisibles = donnees.filter((r) => !r._groupe && !r._plus);
  const basculer = (id: string, plage: boolean) => {
    const n = new Set(selection);
    const cible = !n.has(id);
    if (plage && dernier.current) {
      const i = lignesVisibles.findIndex((r) => r.id === dernier.current), j = lignesVisibles.findIndex((r) => r.id === id);
      if (i >= 0 && j >= 0) for (const r of lignesVisibles.slice(Math.min(i, j), Math.max(i, j) + 1)) cible ? n.add(r.id) : n.delete(r.id);
    } else cible ? n.add(id) : n.delete(id);
    dernier.current = id;
    setSelection(n);
  };
  const basculerTous = (ids: string[], oui: boolean) => { const n = new Set(selection); ids.forEach((i) => (oui ? n.add(i) : n.delete(i))); setSelection(n); };
  const tousPage = lignesVisibles.length > 0 && lignesVisibles.every((r) => selection.has(r.id));
  const quelquesPage = lignesVisibles.some((r) => selection.has(r.id));
  const attrMontant = entite.attributs.find((a) => a.type === 'montant');

  const colonnes: any[] = [
    {
      key: '_sel', width: 40, className: 'df-col-sel',
      title: <Checkbox checked={tousPage} indeterminate={quelquesPage && !tousPage} onChange={(e) => basculerTous(lignesVisibles.map((r) => r.id), e.target.checked)} aria-label={`Sélectionner les ${entite.unite[1]} affichées`} />,
      onCell: (r: any) => (r._groupe !== undefined || r._plus !== undefined ? { colSpan: etat.colonnes.filter((c) => c !== entite.titre).length + 3, className: 'df-cellule-groupe' } : {}),
      render: (_: any, r: any) => {
        if (r._groupe !== undefined) {
          const ids = r._membres.map((x: any) => x.id);
          const tous = ids.every((i: string) => selection.has(i)), certains = ids.some((i: string) => selection.has(i));
          const replie = replies.has(r._groupe);
          return (
            <div className="df-groupe-entete">
              <Checkbox checked={tous} indeterminate={certains && !tous} onChange={(e) => basculerTous(ids, e.target.checked)} aria-label="Sélectionner ce groupe" />
              <button className="df-groupe-bascule" aria-expanded={!replie} onClick={() => { const n = new Set(replies); replie ? n.delete(r._groupe) : n.add(r._groupe); setReplies(n); }}>
                {replie ? <RightOutlined aria-hidden /> : <DownOutlined aria-hidden />} {libelleGroupe(r._groupe)} <span className="df-compte-vue">{f.nombre(ids.length)}</span>
              </button>
              {attrMontant && <span className="df-groupe-somme df-discret">Total <span className="df-nombre">{f.montant(r._membres.reduce((t: number, x: any) => t + (x[attrMontant.cle] || 0), 0))}</span></span>}
            </div>
          );
        }
        if (r._plus !== undefined) return <Button type="link" size="small" className="df-groupe-plus" onClick={() => setPlus({ ...plus, [r._plus]: (plus[r._plus] ?? 10) + 25 })}>Afficher {f.nombre(Math.min(25, r._reste))} de plus <span className="df-discret">· {f.nombre(r._reste)} non affichées</span></Button>;
        return <Checkbox className="df-sel" checked={selection.has(r.id)} onChange={(e: any) => basculer(r.id, !!e.nativeEvent?.shiftKey)} aria-label={`Sélectionner ${r[entite.reference ?? entite.titre]}`} />;
      },
    },
    {
      key: '_titre',
      title: entite.attributs.find((a) => a.cle === entite.titre)!.libelle,
      sorter: true,
      sortOrder: etat.tri[0]?.cle === entite.titre ? (etat.tri[0].sens === 'asc' ? 'ascend' : 'descend') : null,
      dataIndex: entite.titre,
      ellipsis: true,
      render: (_: any, r: any) => (
        <span className="df-cellule-titre">
          {entite.reference && <span className="df-reference">{r[entite.reference]}</span>}
          <span className="df-titre-ligne">{r[entite.titre]}</span>
          {r.urgente && <Tooltip title="Urgente"><ThunderboltFilled className="df-urgente" aria-label="Urgente" /></Tooltip>}
          {r.id === p.activeId && <span className="df-ouverte">Ouverte</span>}
        </span>
      ),
    },
    ...etat.colonnes.filter((c) => c !== entite.titre).map((c) => {
      const a = attr(c);
      const droite = a.type === 'montant' || a.type === 'nombre';
      return {
        key: c, dataIndex: c, title: a.libelle, width: a.largeur, align: droite ? 'right' : 'left', ellipsis: true,
        sorter: true, sortOrder: etat.tri[0]?.cle === c ? (etat.tri[0].sens === 'asc' ? 'ascend' : 'descend') : null,
        render: (v: any) => (p.indisponibles?.includes(c) ? <span className="df-indisponible"><WarningOutlined aria-hidden /> indisponible</span> : a.type === 'etat' ? <StatusBadge entite={entite} valeur={v} /> : a.type === 'personne' ? <Personne nom={v} /> : <Valeur attribut={a} valeur={v} entite={entite} />),
      };
    }),
    {
      key: '_actions', width: 48, fixed: 'right', className: 'df-col-actions',
      render: (_: any, r: any) => (
        <Dropdown trigger={['click']} menu={{ items: itemsMenuLigne(r), onClick: ({ key }) => cliqueMenu(r, key) }} placement="bottomRight">
          <Button type="text" size="small" className="df-bouton-ligne" icon={<MoreOutlined />} aria-label={`Actions sur ${r[entite.reference ?? entite.titre]}`} onClick={(e) => e.stopPropagation()} />
        </Dropdown>
      ),
    },
  ];

  for (const c of colonnes.slice(1)) c.onCell = (r: any) => (r._groupe !== undefined || r._plus !== undefined ? { colSpan: 0 } : {});

  const enTete = (
    <div className="df-entete-page">
      <div>
        <h1 className="df-titre-page">{entite.pluriel}</h1>
        <div className="df-compte" aria-live="polite">
          {p.chargement ? 'Chargement…' : p.erreur ? 'Non chargées' : f.pluriel(total, entite.unite)}
          {p.actualisation && <span className="df-actualise"><ReloadOutlined spin /> Actualisation</span>}
        </div>
      </div>
      <div className="df-entete-actions">
        <Dropdown trigger={['click']} menu={{ items: [
          { key: 'export', label: `Exporter les ${f.pluriel(total, entite.unite)} (CSV)`, icon: <ExportOutlined /> },
          { key: 'imprimer', label: 'Imprimer la liste', icon: <PrinterOutlined /> },
        ] }}>
          <Button icon={<MoreOutlined />} aria-label="Autres actions" />
        </Dropdown>
        {p.traiterALaSuite && etat.vue === 'atraiter' && total > 0 && p.format !== 'telephone' && <Button icon={<ColumnWidthOutlined />} onClick={p.traiterALaSuite}>Traiter à la suite</Button>}
        {peutCreer && (p.format === 'telephone' ? <Button type="primary" shape="circle" icon={<PlusOutlined />} onClick={p.creer} aria-label={entite.creer} /> : <Button type="primary" icon={<PlusOutlined />} onClick={p.creer}>{entite.creer}</Button>)}
      </div>
    </div>
  );

  const triPopover = (
    <div className="df-pop" style={{ width: 300 }}>
      <div className="df-pop-titre">Trier</div>
      {etat.tri.map((t, i) => (
        <div className="df-ligne-tri" key={i}>
          <HolderOutlined className="df-discret" />
          <Select size="small" style={{ flex: 1 }} value={t.cle} onChange={(cle) => majEtat({ tri: etat.tri.map((x, j) => (j === i ? { ...x, cle } : x)) })} options={entite.attributs.filter((a) => a.type !== 'texte' || a.cle === entite.titre).map((a) => ({ value: a.cle, label: a.libelle }))} />
          <Segmented size="small" value={t.sens} onChange={(sens: any) => majEtat({ tri: etat.tri.map((x, j) => (j === i ? { ...x, sens } : x)) })} options={[{ value: 'asc', icon: <ArrowUpOutlined />, title: 'Croissant' }, { value: 'desc', icon: <ArrowDownOutlined />, title: 'Décroissant' }]} />
          {i > 0 && <Button size="small" type="text" onClick={() => majEtat({ tri: etat.tri.filter((_, j) => j !== i) })} aria-label="Retirer ce tri">×</Button>}
        </div>
      ))}
      <Button size="small" type="link" style={{ padding: 0 }} onClick={() => majEtat({ tri: [...etat.tri, { cle: entite.attributs.find((a) => !etat.tri.some((t) => t.cle === a.cle) && a.type !== 'texte')!.cle, sens: 'asc' }] })}>
        + Ajouter un tri secondaire <Nouveau />
      </Button>
    </div>
  );

  const affichage = (
    <div className="df-pop" style={{ width: 280 }}>
      <div className="df-pop-titre">Affichage</div>
      <div className="df-pop-ligne"><span>Densité</span>
        <Segmented size="small" value={p.densite} onChange={p.setDensite} options={[{ value: 'compacte', label: 'Compacte' }, { value: 'confortable', label: 'Confortable' }]} />
      </div>
      <div className="df-pop-sous">Colonnes <span className="df-discret">· glissez ou utilisez les flèches pour les ordonner</span></div>
      <ul className="df-liste-colonnes">
        {[...etat.colonnes.filter((c) => c !== entite.titre).map(attr), ...entite.attributs.filter((a) => !etat.colonnes.includes(a.cle) && a.cle !== entite.titre && a.cle !== entite.reference && (a.type !== 'texte' || a.colonne))].map((a) => {
          const affichees = etat.colonnes.filter((c) => c !== entite.titre);
          const i = affichees.indexOf(a.cle);
          const deplacer = (pas: number) => { const n = [...affichees]; const [x] = n.splice(i, 1); n.splice(i + pas, 0, x); majEtat({ colonnes: n }); };
          return (
            <li key={a.cle} className="df-pop-colonne" draggable={i >= 0}
              onDragStart={(e) => e.dataTransfer.setData('text/plain', a.cle)} onDragOver={(e) => i >= 0 && e.preventDefault()}
              onDrop={(e) => { const de = e.dataTransfer.getData('text/plain'); const n = affichees.filter((c) => c !== de); n.splice(n.indexOf(a.cle) + (affichees.indexOf(de) < i ? 1 : 0), 0, de); majEtat({ colonnes: n }); }}>
              <HolderOutlined className={i >= 0 ? 'df-poignee' : 'df-poignee df-invisible'} aria-hidden />
              <Checkbox checked={i >= 0} onChange={(e) => majEtat({ colonnes: e.target.checked ? [...etat.colonnes, a.cle] : etat.colonnes.filter((c) => c !== a.cle) })}>{a.libelle}</Checkbox>
              <span className="df-espace" />
              {i >= 0 && <>
                <Button size="small" type="text" icon={<UpOutlined />} disabled={i === 0} aria-label={`Monter la colonne ${a.libelle}`} onClick={() => deplacer(-1)} />
                <Button size="small" type="text" icon={<DownOutlined />} disabled={i === affichees.length - 1} aria-label={`Descendre la colonne ${a.libelle}`} onClick={() => deplacer(1)} />
              </>}
            </li>
          );
        })}
      </ul>
      <div className="df-pop-sous">Regrouper par <Nouveau /></div>
      <Select size="small" style={{ width: '100%' }} placeholder="Aucun regroupement" allowClear value={etat.groupe} onChange={(groupe) => { setReplies(new Set()); setPlus({}); majEtat({ groupe, page: 1 }); }}
        options={entite.attributs.filter((a) => ['etat', 'liste', 'personne', 'booleen', 'relation'].includes(a.type)).map((a) => ({ value: a.cle, label: a.libelle }))} />
      <div className="df-separateur" />
      <Button size="small" type="link" style={{ padding: 0 }} onClick={() => majEtat({ colonnes: etatInitial(entite, etat.vue).colonnes, tri: etatInitial(entite, etat.vue).tri, groupe: undefined })}>Rétablir l’affichage par défaut</Button>
      <div className="df-pop-note">Ces réglages sont les vôtres : ils ne changent ni la vue de l’analyste, ni ce que voient les autres. Pour les retrouver, enregistrez-les comme vue personnelle.</div>
    </div>
  );

  const telephone = p.format === 'telephone';
  const [feuille, setFeuille] = useState(false);
  const nbFiltres = etat.filtres.length + (etat.avance ? 1 : 0);
  const barreTelephone = (
    <div className="df-barre-outils">
      <Input className="df-recherche" allowClear prefix={<SearchOutlined />} placeholder="Rechercher…" value={recherche} onChange={(e) => setRecherche(e.target.value)} aria-label="Rechercher" />
      <Button icon={<FilterOutlined />} onClick={() => setFeuille(true)} aria-label={`Filtres et tri${nbFiltres ? `, ${nbFiltres} actifs` : ''}`}>{nbFiltres ? f.nombre(nbFiltres) : null}</Button>
    </div>
  );
  // Feuille du bas : filtres et tri sur téléphone, mêmes pastilles et même éditeur que sur ordinateur.
  const feuilleFiltres = telephone && (
    <Drawer className="df-feuille" open={feuille} onClose={() => setFeuille(false)} placement="bottom" size="auto" title="Filtres et tri"
      footer={<Button type="primary" block onClick={() => setFeuille(false)}>Afficher {f.pluriel(total, entite.unite)}</Button>}>
      <div className="df-feuille-corps">
        <div className="df-pop-sous">Filtres</div>
        <div className="df-pastilles df-pastilles-pile">
          {etat.avance && <PastilleAvance entite={entite} g={etat.avance} valeursConnues={(cle) => [...new Set(p.lignes.map((x) => x[cle]).filter(Boolean))].sort() as string[]} maj={(avance) => majEtat({ avance })} effacer={() => majEtat({ avance: undefined })} />}
          {etat.filtres.map((fl) => (
            <FilterChip key={fl.id} entite={entite} fl={fl} ouvertInitial={fl.id === etat.ouvrirFiltre}
              valeursConnues={(cle) => [...new Set(p.lignes.map((x) => x[cle]).filter(Boolean))].sort() as string[]}
              maj={(n) => majEtat({ filtres: etat.filtres.map((x) => (x.id === n.id ? n : x)), page: 1, ouvrirFiltre: undefined })}
              retirer={() => majEtat({ filtres: etat.filtres.filter((x) => x.id !== fl.id), page: 1 })} />
          ))}
          {!nbFiltres && <span className="df-discret">Aucun filtre.</span>}
        </div>
        <div className="df-feuille-ligne">
          <BoutonFiltrer entite={entite} avance={() => message.info('Le filtre avancé (ET / OU) se règle sur ordinateur ou tablette.')} ajouter={(cle) => { const id = ++idFiltre.current; majEtat({ filtres: [...etat.filtres, filtreParDefaut(attr(cle), id)], ouvrirFiltre: id, page: 1 }); }} />
          {nbFiltres > 0 && <Button type="link" onClick={() => majEtat({ filtres: [], avance: undefined, page: 1 })}>Réinitialiser</Button>}
        </div>
        <div className="df-pop-sous">Trier par</div>
        <div className="df-feuille-ligne">
          <Select style={{ flex: 1 }} value={etat.tri[0]?.cle} onChange={(cle) => majEtat({ tri: [{ cle, sens: etat.tri[0]?.sens ?? 'desc' }] })} options={entite.attributs.filter((a) => a.type !== 'texte' || a.cle === entite.titre).map((a) => ({ value: a.cle, label: a.libelle }))} aria-label="Trier par" />
          <Segmented value={etat.tri[0]?.sens ?? 'desc'} onChange={(sens: any) => majEtat({ tri: [{ cle: etat.tri[0]?.cle ?? entite.titre, sens }] })} options={[{ value: 'asc', icon: <ArrowUpOutlined />, title: 'Croissant' }, { value: 'desc', icon: <ArrowDownOutlined />, title: 'Décroissant' }]} />
        </div>
      </div>
    </Drawer>
  );
  // Liste en lignes riches (cartes) sur téléphone : référence, état, objet, personne, date du besoin, montant.
  const attrPersonne = entite.attributs.find((a) => a.type === 'personne');
  const attrDate = entite.attributs.find((a) => a.cle === 'dateBesoin') ?? entite.attributs.find((a) => a.type === 'date');
  const cartes = (
    <ul className="df-cartes" aria-label={entite.pluriel}>
      {page.map((r: any) => (
        <li key={r.id}>
          <button className={`df-carte${r.id === p.activeId ? ' df-carte-active' : ''}`} onClick={() => p.ouvrir(r.id)}>
            <span className="df-carte-haut">
              {entite.reference && <span className="df-reference">{r[entite.reference]}</span>}
              {r.urgente && <ThunderboltFilled className="df-urgente" aria-label="Urgente" />}
              <span className="df-espace" />
              {entite.etats && <StatusBadge entite={entite} valeur={r.etat} />}
            </span>
            <span className="df-carte-titre">{r[entite.titre]}</span>
            <span className="df-carte-bas">
              {attrPersonne && (p.indisponibles?.includes(attrPersonne.cle) ? <span className="df-indisponible"><WarningOutlined aria-hidden /> indisponible</span> : <Personne nom={r[attrPersonne.cle]} taille={18} />)}
              {attrDate && r[attrDate.cle] && <span className="df-discret df-nombre">{f.date(r[attrDate.cle])}</span>}
              <span className="df-espace" />
              {attrMontant && <span className="df-nombre df-carte-montant">{f.montant(r[attrMontant.cle])}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );

  const barre = telephone ? barreTelephone : (
    <div className="df-barre-outils">
      <Input className="df-recherche" allowClear prefix={<SearchOutlined />} placeholder={`Rechercher par ${[entite.reference && 'référence', 'objet'].filter(Boolean).join(' ou ')}…`.replace('objet', entite.attributs.find((a) => a.cle === entite.titre)!.libelle.toLowerCase())} value={recherche} onChange={(e) => setRecherche(e.target.value)} aria-label="Rechercher" />
      <BoutonFiltrer entite={entite} actifs={nbFiltres} avance={() => {
        const premier = entite.attributs.find((a) => a.filtrable && a.type === 'etat') ?? entite.attributs.find((a) => a.filtrable)!;
        if (!etat.avance) majEtat({ avance: { id: nouvelId(), lien: 'et', conditions: etat.filtres.length ? etat.filtres : [filtreParDefaut(premier, nouvelId())] }, filtres: [], page: 1 });
        setOuvrirAv((n) => n + 1);
      }} ajouter={(cle) => {
        const id = ++idFiltre.current;
        majEtat({ filtres: [...etat.filtres, filtreParDefaut(attr(cle), id)], ouvrirFiltre: id, page: 1 });
      }} />
      <Popover content={triPopover} trigger="click" placement="bottomLeft" arrow={false}><Button icon={<SortAscendingOutlined />}>Trier</Button></Popover>
      <span className="df-espace" />
      <Popover content={affichage} trigger="click" placement="bottomRight" arrow={false}><Button icon={<SlidersOutlined />}>Affichage{etat.groupe ? ' · groupé' : ''}</Button></Popover>
    </div>
  );

  const valeursConnues = (cle: string) => [...new Set(p.lignes.map((x) => x[cle]).filter(Boolean))].sort() as string[];
  const pastilles = (etat.filtres.length > 0 || etat.avance) && (
    <div className="df-pastilles" role="group" aria-label="Filtres actifs">
      {etat.avance && <PastilleAvance key={'av' + ouvrirAv} entite={entite} g={etat.avance} ouvertInitial={ouvrirAv > 0} valeursConnues={valeursConnues}
        maj={(avance) => majEtat({ avance, page: 1 })} effacer={() => majEtat({ avance: undefined, page: 1 })} />}
      {etat.filtres.map((fl) => (
        <FilterChip key={fl.id} entite={entite} fl={fl} ouvertInitial={fl.id === etat.ouvrirFiltre}
          valeursConnues={(cle) => [...new Set(p.lignes.map((x) => x[cle]).filter(Boolean))].sort() as string[]}
          maj={(n) => majEtat({ filtres: etat.filtres.map((x) => (x.id === n.id ? n : x)), page: 1, ouvrirFiltre: undefined })}
          retirer={() => majEtat({ filtres: etat.filtres.filter((x) => x.id !== fl.id), page: 1, ouvrirFiltre: undefined })} />
      ))}
      <Button type="link" size="small" icon={<CloseOutlined />} onClick={() => majEtat({ filtres: [], avance: undefined, page: 1 })}>Effacer les filtres</Button>
      {etat.avance && <div className="df-phrase-filtre"><span className="df-discret">Affiché : </span>{f.pluriel(total, entite.unite)} où {phraseGroupe({ id: 0, lien: 'et', conditions: [...(etat.avance.conditions.length ? [etat.avance] : []), ...etat.filtres] }, entite)}</div>}
    </div>
  );

  const banniere = !attrGroupe && tousPage && total > lignesVisibles.length && (
    <div className="df-banniere-selection" role="status">
      {choisis.length >= total
        ? <>Les {f.pluriel(total, entite.unite)} de la vue sont sélectionnées. <Button type="link" size="small" onClick={() => setSelection(new Set())}>Effacer la sélection</Button></>
        : <>Les {f.pluriel(lignesVisibles.length, entite.unite)} de cette page sont sélectionnées. <Button type="link" size="small" onClick={() => basculerTous(resultat.map((r: any) => r.id), true)}>Sélectionner les {f.pluriel(total, entite.unite)} de la vue</Button></>}
    </div>
  );

  // ---- Actions de masse : le serveur juge chaque enregistrement ; on annonce avant ce qui sera ignoré, après ce qui a échoué.
  const ACTIONS = ['approuver', 'refuser', 'soumettre', 'commander', 'receptionner', 'retirer', 'supprimer'];
  const PARTICIPE: Record<string, [string, string]> = { approuver: ['Approbation', 'approuvée'], refuser: ['Refus', 'refusée'], soumettre: ['Soumission', 'soumise'], commander: ['Commande', 'commandée'], receptionner: ['Réception', 'réceptionnée'], retirer: ['Retrait', 'retirée'], supprimer: ['Suppression', 'supprimée'] };
  const actionsMasse = entite.etats ? ACTIONS.map((cle) => {
    const avec = choisis.map((r: any) => ({ r, a: actionsPermises(r, moi).find((x) => x.cle === cle) }));
    const eligibles = avec.filter((x) => x.a && !x.a.refusee).map((x) => x.r);
    const ignores = avec.filter((x) => !x.a || x.a.refusee).map((x) => ({ r: x.r, raison: x.a?.refusee ?? `${entite.etats!.find((e) => e.cle === x.r.etat)?.libelle} : action indisponible dans cet état.` }));
    const modele = avec.find((x) => x.a)?.a;
    return { cle, eligibles, ignores, modele };
  }).filter((x) => x.modele) : [];
  const accord = (n: number, mot: string) => (n > 1 ? mot + 's' : mot);
  const lancer = (x: (typeof actionsMasse)[number]) => {
    const a = x.modele!;
    let motif = '';
    const m = modal.confirm({
      title: `${a.libelle} ${f.pluriel(x.eligibles.length, entite.unite)} ?`, icon: null, width: 540, okText: a.libelle, cancelText: 'Annuler',
      okButtonProps: { danger: a.danger, disabled: !!a.motifObligatoire },
      content: <ResumeMasse entite={entite} eligibles={x.eligibles} ignores={x.ignores} motif={a.motifObligatoire ? (v) => { motif = v; m.update({ okButtonProps: { danger: true, disabled: !v.trim() } }); } : undefined} />,
      onOk: () => { executer(x.cle, x.eligibles, motif); },
    });
  };
  const executer = async (cle: string, cibles: any[], motif: string) => {
    const [nom, part] = PARTICIPE[cle];
    setMasse({ libelle: nom, fait: 0, total: cibles.length });
    const echecs: { r: any; raison: string }[] = [];
    for (let i = 0; i < cibles.length; i++) {
      const res = await p.traiterUn!(cibles[i].id, cle, motif || undefined, i);
      if (!res.ok) echecs.push({ r: cibles[i], raison: res.raison! });
      setMasse({ libelle: nom, fait: i + 1, total: cibles.length });
    }
    setMasse(null);
    const reussies = cibles.length - echecs.length;
    setSelection((sel) => { const n = new Set(sel); cibles.forEach((r) => !echecs.some((e) => e.r.id === r.id) && n.delete(r.id)); return n; });
    if (!echecs.length) message.success(`${f.pluriel(reussies, entite.unite)} ${accord(reussies, part)}.`);
    else modal.warning({
      title: `${reussies ? `${f.pluriel(reussies, entite.unite)} ${accord(reussies, part)} ; ` : ''}${f.nombre(echecs.length)} non ${accord(echecs.length, 'traitée')}`, width: 540, okText: 'Compris',
      content: <div><p style={{ margin: '0 0 8px' }}>Le serveur a refusé {echecs.length > 1 ? 'celles-ci' : 'celle-ci'} ; rien n’a été fait {echecs.length > 1 ? 'sur elles' : 'sur elle'}. Si {echecs.length > 1 ? 'elles sont encore' : 'elle est encore'} dans la vue, {echecs.length > 1 ? 'elles restent sélectionnées' : 'elle reste sélectionnée'}.</p>
        <ul className="df-liste-masse">{echecs.map((e) => <li key={e.r.id}><span className="df-reference">{e.r[entite.reference!]}</span> {e.raison}</li>)}</ul></div>,
    });
  };
  const exporter = () => {
    const cols = [entite.reference, entite.titre, ...etat.colonnes.filter((c) => c !== entite.titre)].filter(Boolean) as string[];
    const cellule = (r: any, c: string) => { const a = attr(c); const v = r[c]; const t = v == null ? '' : a.type === 'date' ? f.date(v) : a.type === 'etat' ? entite.etats!.find((e) => e.cle === v)?.libelle : a.type === 'booleen' ? (v ? 'Oui' : 'Non') : String(v); return '"' + String(t).replace(/"/g, '""') + '"'; };
    const csv = '\ufeff' + [cols.map((c) => '"' + attr(c).libelle + '"').join(';'), ...choisis.map((r: any) => cols.map((c) => cellule(r, c)).join(';'))].join('\r\n');
    const lien = document.createElement('a');
    lien.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    lien.download = `${entite.pluriel.toLowerCase().replace(/[^a-zà-ÿ]+/g, '-')}-selection.csv`;
    lien.click();
  };
  const barreMasse = () => (
    <div className="df-barre-masse" role="toolbar" aria-label="Actions sur la sélection">
      <span className="df-masse-compte"><b className="df-nombre">{f.nombre(choisis.length)}</b> {accord(choisis.length, entite.feminin ? 'sélectionnée' : 'sélectionné')}</span>
      <span className="df-separateur-v" />
      {masse ? (
        <span className="df-masse-progres" aria-live="polite"><Progress percent={Math.round((100 * masse.fait) / masse.total)} size="small" showInfo={false} style={{ width: 140, margin: 0 }} /> {masse.libelle} : {f.nombre(masse.fait)} sur {f.nombre(masse.total)}</span>
      ) : (
        <>
          {actionsMasse.length === 0 && <span className="df-discret">Aucune action possible sur toute la sélection</span>}
          {actionsMasse.map((x, i) => {
            const aucun = x.eligibles.length === 0;
            if (aucun) return <Tooltip key={x.cle} title={`Aucune des ${f.nombre(choisis.length)} : ${x.ignores[0].raison}`}><span className="df-enveloppe-desactive"><Button disabled icon={x.cle === 'approuver' ? <CheckOutlined /> : undefined}>{x.modele!.libelle}</Button></span></Tooltip>;
            const b = <Button key={x.cle} type={i === actionsMasse.findIndex((y) => y.eligibles.length) && !x.modele!.danger ? 'primary' : 'default'} danger={x.modele!.danger} icon={x.cle === 'approuver' ? <CheckOutlined /> : undefined} onClick={() => lancer(x)}>
              {x.modele!.libelle}{x.modele!.motifObligatoire ? '…' : ''}{x.ignores.length ? <span className="df-masse-n"> · {f.nombre(x.eligibles.length)}</span> : null}
            </Button>;
            return x.ignores.length ? <Tooltip key={x.cle} title={`${f.nombre(x.eligibles.length)} sur ${f.nombre(choisis.length)} : ${f.pluriel(x.ignores.length, entite.unite)} ${x.ignores.length > 1 ? 'seront ignorées' : 'sera ignorée'}.`}>{b}</Tooltip> : b;
          })}
          <Button icon={<ExportOutlined />} onClick={exporter}>Exporter</Button>
        </>
      )}
      <Nouveau titre="Nouveau : actions sur plusieurs lignes, chantier 21 de la feuille de route" />
      <Tooltip title={<>Tout désélectionner <Touche>Échap</Touche></>}><Button type="text" icon={<CloseOutlined />} aria-label="Tout désélectionner" disabled={!!masse} onClick={() => setSelection(new Set())} /></Tooltip>
    </div>
  );

  const vide = p.lignes.length === 0 || compteVue(etat.vue) === 0 && !etat.filtres.length && !etat.recherche;
  const etatVide = vide ? (
    <div className="df-etat-vide">
      <InboxOutlined className="df-etat-vide-icone" aria-hidden />
      <div className="df-etat-vide-titre">{entite.feminin ? 'Aucune' : 'Aucun'} {entite.unite[0]} dans cette vue</div>
      <div className="df-discret">{peutCreer ? `Créez ${entite.feminin ? 'la première' : 'le premier'} : ${entite.feminin ? 'elle apparaîtra' : 'il apparaîtra'} ici.` : 'Rien ne vous attend pour l’instant.'}</div>
      {peutCreer && <Button type="primary" icon={<PlusOutlined />} style={{ marginTop: 12 }} onClick={p.creer}>{entite.creer}</Button>}
    </div>
  ) : (
    <div className="df-etat-vide">
      <SearchOutlined className="df-etat-vide-icone" aria-hidden />
      <div className="df-etat-vide-titre">Aucun résultat pour ces filtres</div>
      <div className="df-discret">Élargissez la recherche ou retirez un filtre.</div>
      <Button style={{ marginTop: 12 }} onClick={() => { setRecherche(''); majEtat({ filtres: [], avance: undefined, recherche: '', page: 1 }); }}>Réinitialiser les filtres</Button>
    </div>
  );

  return (
    <div className="df-datagrid">
      {enTete}
      <Tabs className="df-vues" activeKey={etat.vue} onChange={choisirVue}
        items={[
          ...vues.map((v) => ({ key: v.cle, label: <span>{v.libelle} {!p.erreur && !p.chargement && <span className="df-compte-vue">{f.nombre(compteVue(v.cle))}</span>}</span> })),
          ...vuesPerso.map((v) => ({ key: 'perso:' + v.id, label: <span className="df-onglet-perso"><UserOutlined aria-label="Vue personnelle" /> {v.nom} <span className="df-compte-vue">{f.nombre(appliquer(entite, p.lignes, { ...etat, ...v, recherche: '' } as any, moi).length)}</span></span> })),
        ]}
        tabBarExtraContent={telephone ? null : modifiee ? (
          <span className="df-vue-modifiee" role="status">
            <span className="df-point-modifie" aria-hidden /> Vue modifiée
            <Button size="small" type="text" onClick={retablir}>Rétablir</Button>
            {persoActive ? (
              <Dropdown trigger={['click']} menu={{ items: [{ key: 'maj', label: `Mettre à jour « ${persoActive.nom} »` }, { key: 'nouvelle', label: 'Enregistrer comme nouvelle vue…' }], onClick: ({ key }) => (key === 'maj' ? mettreAJour() : enregistrerNouvelle()) }}>
                <Button size="small" icon={<SaveOutlined />}>Enregistrer <DownOutlined /></Button>
              </Dropdown>
            ) : <Button size="small" icon={<SaveOutlined />} onClick={enregistrerNouvelle}>Enregistrer la vue…</Button>}
            <Nouveau titre="Nouveau : le runtime n’enregistre pas encore de vue personnelle" />
          </span>
        ) : persoActive ? (
          <span className="df-vue-modifiee">
            <span className="df-discret">Vue personnelle · d’après « {vues.find((v) => v.cle === persoActive.base)?.libelle} »</span>
            <Dropdown trigger={['click']} menu={{ items: [{ key: 'renommer', label: 'Renommer…' }, { key: 'supprimer', label: 'Supprimer la vue', danger: true }], onClick: ({ key }) => (key === 'renommer' ? renommer() : supprimerVue()) }}>
              <Button size="small" type="text" icon={<MoreOutlined />} aria-label={`Gérer la vue ${persoActive.nom}`} />
            </Dropdown>
          </span>
        ) : <span className="df-vues-note">Vues de l’analyste <Nouveau titre="Vues métier déclarées dans le modèle : nouvelle notion d’écran, fiche EXT-02 à instruire (DT-4)" /></span>} />
      {barre}
      {p.bandeau}
      {!telephone && pastilles}
      {feuilleFiltres}
      {banniere}
      <div className={`df-cadre-table${p.actualisation ? ' df-actualisation' : ''}`}>
        {p.erreur && !p.chargement ? p.erreur : p.chargement ? (
          telephone ? <SqueletteCartes /> : <SqueletteTable colonnes={etat.colonnes.length + 1} />
        ) : telephone ? (total === 0 ? etatVide : cartes) : (
          <Table
            rowKey="id"
            size="middle"
            columns={colonnes}
            dataSource={donnees}
            pagination={false}
            tableLayout="fixed"
            scroll={{ x: Math.max(900, 300 + colonnes.reduce((t, c) => t + (c.width ?? 0), 0)) }}   // la colonne titre garde au moins 300 px ; au-delà, défilement horizontal
            sticky={{ getContainer: p.conteneur }}
            showSorterTooltip={false}
            locale={{ emptyText: etatVide }}
            rowClassName={(r: any) => (r._groupe !== undefined ? 'df-ligne-groupe' : r._plus !== undefined ? 'df-ligne-plus' : [r.id === p.activeId && 'df-ligne-active', selection.has(r.id) && 'df-ligne-selectionnee'].filter(Boolean).join(' '))}
            onChange={(_, __, s: any) => {
              if (!s.columnKey) return;
              const cle = s.columnKey === '_titre' ? entite.titre : s.columnKey;
              const sens = s.order === 'ascend' ? 'asc' : s.order === 'descend' ? 'desc' : null;
              majEtat({ tri: sens ? [{ cle, sens }] : [] });
            }}
            onRow={(r: any) => (r._groupe !== undefined || r._plus !== undefined ? {} : {
              tabIndex: 0,
              'aria-selected': selection.has(r.id),
              'aria-current': r.id === p.activeId ? 'true' : undefined,
              onClick: (e: any) => { if ((e.target as HTMLElement).closest('button,a,.ant-dropdown,.df-col-sel')) return; if (e.shiftKey || e.metaKey || e.ctrlKey) { e.preventDefault(); basculer(r.id, e.shiftKey); return; } p.ouvrir(r.id); },
              onContextMenu: (e) => { e.preventDefault(); setMenuContexte({ x: e.clientX, y: e.clientY, id: r.id }); },
              onKeyDown: (e) => {
                const tr = e.currentTarget as HTMLElement;
                if (e.key === 'Enter') { e.preventDefault(); p.ouvrir(r.id); }
                else if (e.key === 'x' || e.key === ' ') { e.preventDefault(); basculer(r.id, e.shiftKey); }
                else if (e.key === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); basculerTous(lignesVisibles.map((x) => x.id), true); }
                else if (e.key === 'ArrowDown') { e.preventDefault(); (tr.nextElementSibling as HTMLElement)?.focus(); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); (tr.previousElementSibling as HTMLElement)?.focus(); }
                else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const b = tr.getBoundingClientRect(); setMenuContexte({ x: b.right - 220, y: b.bottom, id: r.id }); }
              },
            }) as any}
          />
        )}
      </div>
      {!p.chargement && !p.erreur && total > TAILLE_PAGE && !attrGroupe && (
        <div className="df-pagination">
          <span className="df-discret">{f.nombre((etat.page - 1) * TAILLE_PAGE + 1)}–{f.nombre(Math.min(total, etat.page * TAILLE_PAGE))} sur {f.pluriel(total, entite.unite)}</span>
          <Pagination size="small" current={etat.page} pageSize={TAILLE_PAGE} total={total} showSizeChanger={false} onChange={(page) => { majEtat({ page }); p.conteneur().scrollTo({ top: 0 }); }} />
        </div>
      )}
      {menuContexte && (
        <Dropdown open trigger={[]} onOpenChange={(o) => !o && setMenuContexte(null)}
          menu={{ items: itemsMenuLigne(p.lignes.find((x) => x.id === menuContexte.id)), onClick: ({ key }) => cliqueMenu(p.lignes.find((x) => x.id === menuContexte.id), key) }}>
          <span style={{ position: 'fixed', left: menuContexte.x, top: menuContexte.y, width: 1, height: 1 }} />
        </Dropdown>
      )}
      <div className="df-aide-clavier df-discret">
        <Touche>↑</Touche><Touche>↓</Touche> parcourir · <Touche>Entrée</Touche> ouvrir · <Touche>X</Touche> sélectionner · <Touche>Maj</Touche>+clic plage · <Touche>Maj</Touche>+<Touche>F10</Touche> menu de la ligne
      </div>
      {choisis.length > 0 && !telephone && barreMasse()}
    </div>
  );
}

function SqueletteTable({ colonnes }: { colonnes: number }) {
  // Squelette proportionné : mêmes hauteurs de ligne et largeurs que le tableau, pas de pourcentage inventé.
  const largeurs = [38, 14, 14, 10, 12, 12, 14];
  return (
    <div className="df-squelette" aria-busy="true" aria-label="Chargement de la liste">
      <div className="df-squelette-entete">{Array.from({ length: colonnes }).map((_, i) => <Skeleton.Input key={i} active size="small" style={{ width: largeurs[i % 7] * 6, minWidth: 40, height: 10 }} />)}</div>
      {Array.from({ length: 12 }).map((_, l) => (
        <div className="df-squelette-ligne" key={l}>
          {Array.from({ length: colonnes }).map((_, i) => <Skeleton.Input key={i} active size="small" style={{ width: (largeurs[i % 7] * 6 * (0.6 + ((l * 7 + i * 3) % 5) / 10)), minWidth: 30, height: 12 }} />)}
        </div>
      ))}
    </div>
  );
}

function NomDeVue({ initial, pris, onChange, base }: { initial: string; pris: (n: string) => boolean; onChange: (v: string) => void; base?: string }) {
  const [v, setV] = useState(initial);
  return (
    <div className="df-nom-vue">
      <label htmlFor="nom-vue" className="df-champ-libelle">Nom de la vue</label>
      <Input id="nom-vue" autoFocus value={v} maxLength={40} placeholder="Ex. : Urgentes de Dakar" status={pris(v) ? 'error' : undefined} onChange={(e) => { setV(e.target.value); onChange(e.target.value); }} />
      {pris(v) && <div className="df-erreur-champ">Une vue porte déjà ce nom.</div>}
      <p className="df-discret">Elle garde vos filtres, votre tri, vos colonnes et votre regroupement{base ? `, à partir de la vue « ${base} »` : ''}. Visible par vous seul : une vue pour toute l’équipe se demande à l’analyste.</p>
    </div>
  );
}

function ResumeMasse({ entite, eligibles, ignores, motif }: { entite: Entite; eligibles: any[]; ignores: { r: any; raison: string }[]; motif?: (v: string) => void }) {
  const [v, setV] = useState('');
  const [touche, setTouche] = useState(false);
  const ref = (r: any) => r[entite.reference ?? entite.titre];
  return (
    <div className="df-resume-masse">
      <p>{eligibles.slice(0, 6).map(ref).join(', ')}{eligibles.length > 6 ? ` et ${f.nombre(eligibles.length - 6)} autres` : ''}. Chaque décision sera tracée à votre nom.</p>
      {ignores.length > 0 && <>
        <p className="df-masse-ignorees"><b>{f.pluriel(ignores.length, entite.unite)} {ignores.length > 1 ? 'seront ignorées' : 'sera ignorée'} :</b></p>
        <ul className="df-liste-masse">{ignores.slice(0, 5).map((x) => <li key={x.r.id}><span className="df-reference">{ref(x.r)}</span> {x.raison}</li>)}{ignores.length > 5 && <li className="df-discret">et {f.nombre(ignores.length - 5)} autres</li>}</ul>
      </>}
      {motif && <>
        <p style={{ margin: '8px 0 4px' }}>Le motif est obligatoire : il sera transmis à chaque demandeur.</p>
        <Input.TextArea autoFocus aria-required placeholder="Motif du refus" autoSize={{ minRows: 2 }} value={v} status={touche && !v.trim() ? 'error' : undefined} onBlur={() => setTouche(true)} onChange={(e) => { setV(e.target.value); motif(e.target.value); }} />
        {touche && !v.trim() && <div className="df-erreur-champ">Indiquez le motif du refus.</div>}
      </>}
    </div>
  );
}

function SqueletteCartes() {
  return (
    <div className="df-squelette" aria-busy="true" aria-label="Chargement de la liste">
      {Array.from({ length: 7 }).map((_, l) => (
        <div className="df-squelette-carte" key={l}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><Skeleton.Input active size="small" style={{ width: 70, minWidth: 70, height: 10 }} /><Skeleton.Input active size="small" style={{ width: 80, minWidth: 80, height: 14 }} /></div>
          <Skeleton.Input active size="small" style={{ width: 160 + ((l * 41) % 90), minWidth: 120, height: 12, marginTop: 8 }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}><Skeleton.Input active size="small" style={{ width: 110, minWidth: 110, height: 10 }} /><Skeleton.Input active size="small" style={{ width: 90, minWidth: 90, height: 10 }} /></div>
        </div>
      ))}
    </div>
  );
}
