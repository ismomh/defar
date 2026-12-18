// DataGrid générique : en-tête de page, vues, barre d'outils, pastilles de filtres, tableau, menu de ligne.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, Dropdown, Input, Pagination, Popover, Segmented, Select, Skeleton, Table, Tabs, Tooltip } from 'antd';
import { MoreOutlined, PlusOutlined, SearchOutlined, SortAscendingOutlined, SlidersOutlined, ExportOutlined, PrinterOutlined, ArrowUpOutlined, ArrowDownOutlined, ExpandOutlined, LinkOutlined, LayoutOutlined, ThunderboltFilled, BorderOuterOutlined, ColumnWidthOutlined, HolderOutlined, ReloadOutlined, InboxOutlined } from '@ant-design/icons';
import type { Entite } from '../modele';
import { BoutonFiltrer, FilterChip, filtreParDefaut, satisfait, type Filtre } from './filtres';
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
}

export const TAILLE_PAGE = 50;

export function etatInitial(entite: Entite, vue: string): EtatListe {
  return { vue, recherche: '', filtres: [], tri: [{ cle: entite.attributs.find((a) => a.type === 'date')?.cle ?? entite.titre, sens: 'desc' }], page: 1, colonnes: entite.attributs.filter((a) => a.colonne).map((a) => a.cle) };
}

export function appliquer(entite: Entite, lignes: any[], e: EtatListe, moi: Persona) {
  const vue = entite.vues.find((v) => v.cle === e.vue) ?? entite.vues[0];
  let r = lignes.filter((x) => vue.filtre(x, moi.nom));
  if (e.recherche) {
    const q = e.recherche.toLowerCase();
    r = r.filter((x) => [x[entite.titre], entite.reference && x[entite.reference]].some((v) => String(v ?? '').toLowerCase().includes(q)));
  }
  for (const fl of e.filtres) {
    const a = entite.attributs.find((x) => x.cle === fl.cle)!;
    r = r.filter((x) => satisfait(x, fl, a));
  }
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
  avance: () => void;
  creer?: () => void;
}

export function DataGrid(p: Props) {
  const { entite, etat, majEtat, moi } = p;
  const resultat = useMemo(() => appliquer(entite, p.lignes, etat, moi), [entite, p.lignes, etat, moi]);
  const total = resultat.length;
  const page = resultat.slice((etat.page - 1) * TAILLE_PAGE, etat.page * TAILLE_PAGE);
  const vues = entite.vues.filter((v) => !v.pour || v.pour.includes(moi.cle));
  const compteVue = (cle: string) => appliquer(entite, p.lignes, { ...etat, vue: cle, filtres: [], recherche: '' }, moi).length;
  const [menuContexte, setMenuContexte] = useState<{ x: number; y: number; id: string } | null>(null);
  const [recherche, setRecherche] = useState(etat.recherche);
  const idFiltre = useRef(100);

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

  const colonnes: any[] = [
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
        </span>
      ),
    },
    ...etat.colonnes.filter((c) => c !== entite.titre).map((c) => {
      const a = attr(c);
      const droite = a.type === 'montant' || a.type === 'nombre';
      return {
        key: c, dataIndex: c, title: a.libelle, width: a.largeur, align: droite ? 'right' : 'left', ellipsis: true,
        sorter: true, sortOrder: etat.tri[0]?.cle === c ? (etat.tri[0].sens === 'asc' ? 'ascend' : 'descend') : null,
        render: (v: any) => (a.type === 'etat' ? <StatusBadge entite={entite} valeur={v} /> : a.type === 'personne' ? <Personne nom={v} /> : <Valeur attribut={a} valeur={v} entite={entite} />),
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

  const enTete = (
    <div className="df-entete-page">
      <div>
        <h1 className="df-titre-page">{entite.pluriel}</h1>
        <div className="df-compte" aria-live="polite">
          {p.chargement ? 'Chargement…' : f.pluriel(total, entite.unite)}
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
        {peutCreer && <Button type="primary" icon={<PlusOutlined />} onClick={p.creer}>{entite.creer}</Button>}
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
      <div className="df-pop-sous">Colonnes</div>
      {entite.attributs.filter((a) => a.cle !== entite.titre && a.cle !== entite.reference && a.type !== 'texte' || (a.colonne && a.cle !== entite.titre)).map((a) => (
        <label key={a.cle} className="df-pop-colonne">
          <HolderOutlined className="df-discret" aria-hidden />
          <Checkbox checked={etat.colonnes.includes(a.cle)} onChange={(e) => majEtat({ colonnes: e.target.checked ? [...etat.colonnes, a.cle] : etat.colonnes.filter((c) => c !== a.cle) })}>{a.libelle}</Checkbox>
        </label>
      ))}
      <div className="df-pop-sous">Regrouper par <Nouveau /></div>
      <Select size="small" style={{ width: '100%' }} placeholder="Aucun regroupement" disabled options={[]} />
      <div className="df-separateur" />
      <Button size="small" type="link" style={{ padding: 0 }} onClick={() => majEtat({ colonnes: etatInitial(entite, etat.vue).colonnes, tri: etatInitial(entite, etat.vue).tri })}>Rétablir l’affichage par défaut</Button>
      <div className="df-pop-note">Ces réglages sont les vôtres : ils ne changent ni la vue de l’analyste, ni ce que voient les autres.</div>
    </div>
  );

  const barre = (
    <div className="df-barre-outils">
      <Input className="df-recherche" allowClear prefix={<SearchOutlined />} placeholder={`Rechercher par ${[entite.reference && 'référence', 'objet'].filter(Boolean).join(' ou ')}…`.replace('objet', entite.attributs.find((a) => a.cle === entite.titre)!.libelle.toLowerCase())} value={recherche} onChange={(e) => setRecherche(e.target.value)} aria-label="Rechercher" />
      <BoutonFiltrer entite={entite} avance={p.avance} ajouter={(cle) => {
        const id = ++idFiltre.current;
        majEtat({ filtres: [...etat.filtres, filtreParDefaut(attr(cle), id)], ouvrirFiltre: id, page: 1 });
      }} />
      <Popover content={triPopover} trigger="click" placement="bottomLeft" arrow={false}><Button icon={<SortAscendingOutlined />}>Trier</Button></Popover>
      <span className="df-espace" />
      <Popover content={affichage} trigger="click" placement="bottomRight" arrow={false}><Button icon={<SlidersOutlined />}>Affichage</Button></Popover>
    </div>
  );

  const pastilles = etat.filtres.length > 0 && (
    <div className="df-pastilles" role="group" aria-label="Filtres actifs">
      {etat.filtres.map((fl) => (
        <FilterChip key={fl.id} entite={entite} fl={fl} ouvertInitial={fl.id === etat.ouvrirFiltre}
          valeursConnues={(cle) => [...new Set(p.lignes.map((x) => x[cle]).filter(Boolean))].sort() as string[]}
          maj={(n) => majEtat({ filtres: etat.filtres.map((x) => (x.id === n.id ? n : x)), page: 1, ouvrirFiltre: undefined })}
          retirer={() => majEtat({ filtres: etat.filtres.filter((x) => x.id !== fl.id), page: 1, ouvrirFiltre: undefined })} />
      ))}
      <Button type="link" size="small" onClick={() => majEtat({ filtres: [], page: 1 })}>Réinitialiser</Button>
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
      <Button style={{ marginTop: 12 }} onClick={() => { setRecherche(''); majEtat({ filtres: [], recherche: '', page: 1 }); }}>Réinitialiser les filtres</Button>
    </div>
  );

  return (
    <div className="df-datagrid">
      {enTete}
      <Tabs className="df-vues" activeKey={etat.vue} onChange={(vue) => majEtat({ vue, page: 1 })}
        items={vues.map((v) => ({ key: v.cle, label: <span>{v.libelle} <span className="df-compte-vue">{f.nombre(compteVue(v.cle))}</span></span> }))}
        tabBarExtraContent={<span className="df-vues-note">Vues de l’analyste <Nouveau titre="Vues métier déclarées dans le modèle : nouvelle notion d’écran, fiche EXT-02 à instruire (DT-4)" /></span>} />
      {barre}
      {pastilles}
      <div className={`df-cadre-table${p.actualisation ? ' df-actualisation' : ''}`}>
        {p.chargement ? (
          <SqueletteTable colonnes={etat.colonnes.length + 1} />
        ) : (
          <Table
            rowKey="id"
            size="middle"
            columns={colonnes}
            dataSource={page}
            pagination={false}
            tableLayout="fixed"
            scroll={{ x: 900 }}
            sticky={{ getContainer: p.conteneur }}
            showSorterTooltip={false}
            locale={{ emptyText: etatVide }}
            rowClassName={(r) => (r.id === p.activeId ? 'df-ligne-active' : '')}
            onChange={(_, __, s: any) => {
              if (!s.columnKey) return;
              const cle = s.columnKey === '_titre' ? entite.titre : s.columnKey;
              const sens = s.order === 'ascend' ? 'asc' : s.order === 'descend' ? 'desc' : null;
              majEtat({ tri: sens ? [{ cle, sens }] : [] });
            }}
            onRow={(r) => ({
              tabIndex: 0,
              'aria-selected': r.id === p.activeId,
              onClick: (e) => { if ((e.target as HTMLElement).closest('button,a,.ant-dropdown')) return; p.ouvrir(r.id); },
              onContextMenu: (e) => { e.preventDefault(); setMenuContexte({ x: e.clientX, y: e.clientY, id: r.id }); },
              onKeyDown: (e) => {
                const tr = e.currentTarget as HTMLElement;
                if (e.key === 'Enter') { e.preventDefault(); p.ouvrir(r.id); }
                else if (e.key === 'ArrowDown') { e.preventDefault(); (tr.nextElementSibling as HTMLElement)?.focus(); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); (tr.previousElementSibling as HTMLElement)?.focus(); }
                else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const b = tr.getBoundingClientRect(); setMenuContexte({ x: b.right - 220, y: b.bottom, id: r.id }); }
              },
            }) as any}
          />
        )}
      </div>
      {!p.chargement && total > TAILLE_PAGE && (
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
        <Touche>↑</Touche><Touche>↓</Touche> parcourir · <Touche>Entrée</Touche> ouvrir · <Touche>Maj</Touche>+<Touche>F10</Touche> menu de la ligne
      </div>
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
