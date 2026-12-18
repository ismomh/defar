// FilterChip et éditeur de filtre : « Champ · opérateur · valeur », opérateurs selon le type, et seulement ceux-là.
import { useMemo, useState } from 'react';
import { Button, DatePicker, Dropdown, Input, InputNumber, Popover, Select, Space } from 'antd';
import { CloseOutlined, FilterOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { Attribut, Entite } from '../modele';
import { AUJOURDHUI } from '../donnees';
import * as f from '../format';
import { Nouveau } from './petits';

export interface Filtre { id: number; cle: string; op: string; valeur?: any }

type Op = { cle: string; libelle: string; sansValeur?: boolean; deux?: boolean };

const OPS_TEXTE: Op[] = [
  { cle: 'contient', libelle: 'contient' }, { cle: 'est', libelle: 'est' }, { cle: 'nestPas', libelle: 'n’est pas' },
  { cle: 'vide', libelle: 'est vide', sansValeur: true }, { cle: 'nonVide', libelle: 'n’est pas vide', sansValeur: true },
];
const OPS_NOMBRE: Op[] = [
  { cle: 'eq', libelle: '=' }, { cle: 'ne', libelle: '≠' }, { cle: 'lt', libelle: '<' }, { cle: 'le', libelle: '≤' },
  { cle: 'gt', libelle: '>' }, { cle: 'ge', libelle: '≥' }, { cle: 'entre', libelle: 'entre', deux: true }, { cle: 'vide', libelle: 'est vide', sansValeur: true },
];
const OPS_DATE: Op[] = [
  { cle: 'eq', libelle: 'est le' }, { cle: 'ne', libelle: 'n’est pas le' }, { cle: 'lt', libelle: 'avant le' }, { cle: 'le', libelle: 'au plus tard le' },
  { cle: 'gt', libelle: 'après le' }, { cle: 'ge', libelle: 'au plus tôt le' }, { cle: 'entre', libelle: 'entre', deux: true },
  { cle: 'aujourdhui', libelle: 'est aujourd’hui', sansValeur: true }, { cle: '7j', libelle: 'dans les 7 derniers jours', sansValeur: true },
  { cle: 'mois', libelle: 'est ce mois-ci', sansValeur: true }, { cle: 'vide', libelle: 'est vide', sansValeur: true },
];
const OPS_LISTE: Op[] = [{ cle: 'est', libelle: 'est' }, { cle: 'nestPas', libelle: 'n’est pas' }];
const OPS_RELATION: Op[] = [{ cle: 'est', libelle: 'est' }, { cle: 'vide', libelle: 'est vide', sansValeur: true }, { cle: 'nonVide', libelle: 'n’est pas vide', sansValeur: true }];
const OPS_BOOLEEN: Op[] = [{ cle: 'est', libelle: 'est' }];

export function operateurs(a: Attribut): Op[] {
  switch (a.type) {
    case 'texte': case 'reference': return OPS_TEXTE;
    case 'montant': case 'nombre': return OPS_NOMBRE;
    case 'date': return OPS_DATE;
    case 'liste': case 'etat': return OPS_LISTE;
    case 'personne': case 'relation': return OPS_RELATION;
    case 'booleen': return OPS_BOOLEEN;
  }
}

const memeJour = (a: Date, b: Date) => a.toDateString() === b.toDateString();

// Évaluation d'un filtre. Dans le runtime, le filtre est traduit en requête et exécuté par le serveur.
export function satisfait(r: any, fl: Filtre, a: Attribut): boolean {
  const v = r[fl.cle];
  const x = fl.valeur;
  const vide = v === undefined || v === null || v === '';
  switch (fl.op) {
    case 'vide': return vide;
    case 'nonVide': return !vide;
    case 'contient': return !x || String(v ?? '').toLowerCase().includes(String(x).toLowerCase());
    case 'est':
      if (a.type === 'booleen') return x === undefined || !!v === x;
      if (Array.isArray(x)) return x.length === 0 || x.includes(v);
      return x === undefined || x === '' || (a.type === 'date' ? memeJour(v, x) : String(v).toLowerCase() === String(x).toLowerCase());
    case 'nestPas':
      if (Array.isArray(x)) return !x.includes(v);
      return x === undefined || x === '' || String(v).toLowerCase() !== String(x).toLowerCase();
    case 'aujourdhui': return !vide && memeJour(v, AUJOURDHUI);
    case '7j': return !vide && v <= AUJOURDHUI && (AUJOURDHUI.getTime() - v.getTime()) / 864e5 <= 7;
    case 'mois': return !vide && v.getMonth() === AUJOURDHUI.getMonth() && v.getFullYear() === AUJOURDHUI.getFullYear();
  }
  if (x === undefined || x === null || (fl.op === 'entre' && (!x?.[0] && x?.[0] !== 0))) return true;
  if (vide) return false;
  const n = (y: any) => (y instanceof Date ? new Date(y.getFullYear(), y.getMonth(), y.getDate()).getTime() : y);
  const a1 = n(v);
  switch (fl.op) {
    case 'eq': return a1 === n(x);
    case 'ne': return a1 !== n(x);
    case 'lt': return a1 < n(x);
    case 'le': return a1 <= n(x);
    case 'gt': return a1 > n(x);
    case 'ge': return a1 >= n(x);
    case 'entre': return a1 >= n(x[0]) && (x[1] === undefined || x[1] === null || a1 <= n(x[1]));
  }
  return true;
}

export function texteValeur(a: Attribut, fl: Filtre, entite: Entite): string {
  const op = operateurs(a).find((o) => o.cle === fl.op);
  if (op?.sansValeur) return '';
  const x = fl.valeur;
  const un = (y: any) => (a.type === 'montant' ? f.montant(y) : a.type === 'date' ? f.date(y) : a.type === 'etat' ? entite.etats!.find((e) => e.cle === y)?.libelle : a.type === 'booleen' ? (y ? 'Oui' : 'Non') : String(y));
  if (x === undefined || x === null || x === '' || (Array.isArray(x) && x.length === 0)) return '…';
  if (fl.op === 'entre') return `${x[0] != null ? un(x[0]) : '…'} et ${x[1] != null ? un(x[1]) : '…'}`;
  if (Array.isArray(x)) return x.length > 2 ? `${un(x[0])}, ${un(x[1])} +${x.length - 2}` : x.map(un).join(', ');
  return un(x);
}

function EditeurValeur({ a, fl, maj, entite, valeursConnues }: { a: Attribut; fl: Filtre; maj: (v: any) => void; entite: Entite; valeursConnues: string[] }) {
  const op = operateurs(a).find((o) => o.cle === fl.op)!;
  if (op.sansValeur) return null;
  const options = a.type === 'etat' ? entite.etats!.map((e) => ({ value: e.cle, label: e.libelle })) : (a.valeurs ?? valeursConnues).map((v) => ({ value: v, label: v }));
  switch (a.type) {
    case 'texte': case 'reference':
      return <Input autoFocus placeholder="Valeur" value={fl.valeur ?? ''} onChange={(e) => maj(e.target.value)} />;
    case 'montant': case 'nombre': {
      const champ = (v: any, set: (n: any) => void, ph = 'Valeur') => (
        <InputNumber autoFocus style={{ width: '100%' }} placeholder={ph} value={v} onChange={set}
          formatter={(n) => (n === undefined || n === '' ? '' : f.nombre(Number(n)))} parser={(s) => Number((s ?? '').replace(/\D/g, ''))}
          suffix={a.type === 'montant' ? 'FCFA' : undefined} />
      );
      if (op.deux) return <Space.Compact block>{champ(fl.valeur?.[0], (n) => maj([n, fl.valeur?.[1]]), 'De')}{champ(fl.valeur?.[1], (n) => maj([fl.valeur?.[0], n]), 'À')}</Space.Compact>;
      return champ(fl.valeur, maj);
    }
    case 'date':
      if (op.deux) return <DatePicker.RangePicker format="DD/MM/YYYY" style={{ width: '100%' }} value={fl.valeur ? [fl.valeur[0] && dayjs(fl.valeur[0]), fl.valeur[1] && dayjs(fl.valeur[1])] as any : undefined} onChange={(v) => maj(v ? [v[0]?.toDate(), v[1]?.toDate()] : undefined)} />;
      return <DatePicker autoFocus format="DD/MM/YYYY" style={{ width: '100%' }} value={fl.valeur ? dayjs(fl.valeur) : undefined} onChange={(v) => maj(v?.toDate())} />;
    case 'booleen':
      return <Select style={{ width: '100%' }} value={fl.valeur} onChange={maj} options={[{ value: true, label: 'Oui' }, { value: false, label: 'Non' }]} />;
    default:
      return <Select autoFocus mode="multiple" showSearch={{ optionFilterProp: 'label' }} placeholder={a.type === 'relation' || a.type === 'personne' ? 'Rechercher…' : 'Choisir…'} style={{ width: '100%' }} value={fl.valeur ?? []} onChange={maj} options={options} maxTagCount="responsive" />;
  }
}

export function FilterChip({ entite, fl, maj, retirer, ouvertInitial, valeursConnues }: { entite: Entite; fl: Filtre; maj: (fl: Filtre) => void; retirer: () => void; ouvertInitial?: boolean; valeursConnues: (cle: string) => string[] }) {
  const a = entite.attributs.find((x) => x.cle === fl.cle)!;
  const [ouvert, setOuvert] = useState(!!ouvertInitial);
  const op = operateurs(a).find((o) => o.cle === fl.op)!;
  const contenu = (
    <div className="df-editeur-filtre" onKeyDown={(e) => { if (e.key === 'Enter') setOuvert(false); }}>
      <div className="df-editeur-titre">{a.libelle}</div>
      <Select size="middle" style={{ width: '100%' }} value={fl.op} onChange={(op) => maj({ ...fl, op, valeur: op === 'entre' ? [] : ['est', 'nestPas'].includes(op) && Array.isArray(fl.valeur) ? fl.valeur : undefined })}
        options={operateurs(a).map((o) => ({ value: o.cle, label: o.libelle }))} />
      <EditeurValeur a={a} fl={fl} entite={entite} maj={(valeur) => maj({ ...fl, valeur })} valeursConnues={valeursConnues(a.cle)} />
      <div className="df-editeur-pied">
        <Button type="text" size="small" danger onClick={retirer}>Retirer ce filtre</Button>
        <Button size="small" onClick={() => setOuvert(false)}>Fermer</Button>
      </div>
    </div>
  );
  const valeur = texteValeur(a, fl, entite);
  return (
    <span className="df-pastille">
      <Popover content={contenu} trigger="click" open={ouvert} onOpenChange={setOuvert} placement="bottomLeft" arrow={false} destroyOnHidden>
        <button className="df-pastille-corps" aria-label={`Filtre : ${a.libelle} ${op.libelle} ${valeur}. Modifier`}>
          <span className="df-pastille-champ">{a.libelle}</span>
          <span className="df-pastille-op">{op.libelle}</span>
          {valeur && <span className="df-pastille-valeur">{valeur}</span>}
        </button>
      </Popover>
      <button className="df-pastille-retirer" aria-label={`Retirer le filtre ${a.libelle}`} onClick={retirer}><CloseOutlined /></button>
    </span>
  );
}

export function BoutonFiltrer({ entite, ajouter, avance }: { entite: Entite; ajouter: (cle: string) => void; avance: () => void }) {
  const [q, setQ] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const champs = useMemo(() => entite.attributs.filter((a) => a.filtrable && a.libelle.toLowerCase().includes(q.toLowerCase())), [entite, q]);
  return (
    <Dropdown
      open={ouvert}
      onOpenChange={(o) => { setOuvert(o); if (!o) setQ(''); }}
      trigger={['click']}
      popupRender={(menu) => (
        <div className="df-menu-champs">
          <Input autoFocus variant="borderless" prefix={<SearchOutlined />} placeholder="Filtrer par…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <div className="df-separateur" />
          {menu}
        </div>
      )}
      menu={{
        items: [
          ...champs.map((a) => ({ key: a.cle, label: a.libelle })),
          ...(champs.length === 0 ? [{ key: '_', label: 'Aucun champ', disabled: true }] : []),
          { type: 'divider' as const },
          { key: '_avance', label: <span>Filtre avancé (ET / OU) <Nouveau /></span> },
        ],
        onClick: ({ key }) => { setOuvert(false); setQ(''); if (key === '_avance') avance(); else ajouter(key); },
      }}
    >
      <Button icon={<FilterOutlined />}>Filtrer</Button>
    </Dropdown>
  );
}

export function filtreParDefaut(a: Attribut, id: number): Filtre {
  const op = a.type === 'montant' || a.type === 'nombre' ? 'ge' : a.type === 'date' ? 'lt' : operateurs(a)[0].cle;
  return { id, cle: a.cle, op, valeur: a.type === 'booleen' ? true : undefined };
}
