// Valeur d'un filtre : sa lecture en clair et sa saisie selon l'attribut et l'opérateur, partagées par les pastilles et
// par le filtre avancé.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { DatePicker, Input, InputNumber, Select } from 'antd';
import dayjs from 'dayjs';
import type { Lien, Membre, Reference } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { formaterDate } from '../formats/dates';
import { estComplet, PERIODES, sansValeur, sorteDeFiltre, type Filtre, type Operateur } from '../modele/filtres';
import { libelleDEnumeration } from '../modele/modele';
import { texteDeValeur } from '../modele/valeurs';
import { cles } from '../outils';
import { SelectLien } from './Saisie';

const INTROUVABLE = 'élément introuvable';

/** Lecture d'un enregistrement lié dont seul l'identifiant est connu (l'adresse n'en porte pas la désignation). */
function useLectureDeLien() {
  const { api } = useSocle();
  const { cle } = useApplication();
  return (entite: Reference, lien: Lien) => ({
    queryKey: cles.enregistrement(cle, entite, lien.id),
    queryFn: ({ signal }: { signal: AbortSignal }) => api.lire(entite, lien.id, signal),
    enabled: !lien._display,
    retry: false,
    staleTime: 60_000,
  });
}

/** Désignation d'un enregistrement lié : choisie à l'écran, ou lue. */
function NomDuLien({ entite, lien }: { entite: Reference; lien: Lien }) {
  const { data, isError } = useQuery(useLectureDeLien()(entite, lien));
  return <>{lien._display || data?._display || (isError ? INTROUVABLE : '…')}</>;
}

/** Choix d'une ou plusieurs valeurs liées, désignées par leur nom et jamais par leur identifiant. */
function ChoixDeLien({ cible, valeur, multiple, definir, nom }: { cible: Reference; valeur: Lien[]; multiple: boolean; definir(valeur: unknown): void; nom: string }) {
  const lecture = useLectureDeLien();
  const lus = useQueries({ queries: valeur.map((l) => lecture(cible, l)) });
  const nommes = valeur.map((l, i): Lien => ({ ...l, _display: l._display || lus[i]?.data?._display || (lus[i]?.isError ? INTROUVABLE : '…') }));
  return <SelectLien multiple={multiple} cible={cible} valeur={multiple ? nommes : (nommes[0] ?? null)} onChange={definir} videPermis aria-label={nom} />;
}

export function ValeurDeFiltre({ filtre, membre }: { filtre: Filtre; membre: Membre }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const { valeur, operateur } = filtre;
  if (!estComplet(filtre)) return null;
  if (operateur === 'periode') return <>{PERIODES.find((p) => p.code === valeur)?.libelle}</>;
  if (membre.kind === 'relation') {
    const liens = (Array.isArray(valeur) ? valeur : [valeur]) as Lien[];
    return <>{liens.map((l, i) => <span key={l.id}>{i ? ', ' : ''}<NomDuLien entite={membre.target ?? ''} lien={l} /></span>)}</>;
  }
  const date = membre.type === 'date' || membre.type === 'datetime';
  const une = (v: unknown): string => (membre.type === 'enum' ? libelleDEnumeration(meta, membre.enum, v) : typeof v === 'boolean' ? (v ? 'oui' : 'non') : date ? formaterDate(v) : typeof v === 'string' ? v : texteDeValeur(meta, membre, v, region));
  if (operateur === 'entre') {
    const [a, b] = valeur as unknown[];
    return <>{a !== null && a !== undefined ? une(a) : '…'} et {b !== null && b !== undefined ? une(b) : '…'}</>;
  }
  return <>{Array.isArray(valeur) ? valeur.map(une).join(', ') : une(valeur)}</>;
}

/** Valeur à garder quand l'opérateur change : la même si elle a encore un sens, sinon rien. */
export function convertirValeur(de: Operateur, vers: Operateur, valeur: unknown): unknown {
  const forme = (o: Operateur) => (o === 'parmi' ? 'liste' : o === 'entre' ? 'bornes' : o === 'periode' ? 'periode' : sansValeur(o) ? 'rien' : 'une');
  const [a, b] = [forme(de), forme(vers)];
  if (a === b) return valeur;
  if (valeur === undefined || valeur === null) return undefined;
  if (a === 'une' && b === 'liste') return [valeur];
  if (a === 'une' && b === 'bornes') return [valeur, null];
  if ((a === 'liste' || a === 'bornes') && b === 'une') return (valeur as unknown[])[0] ?? undefined;
  return undefined;
}

interface ProprietesDeSaisie {
  filtre: Filtre;
  membre: Membre;
  nom: string;
  definir(valeur: unknown): void;
  /** Entrée dans un champ rempli. */
  valider(): void;
  /** Le champ prend le focus dès qu'il paraît. */
  focus?: boolean;
}

/** Saisie de la valeur ; rien pour un opérateur sans valeur. */
export function SaisieDeValeur({ filtre, membre, nom, definir, valider, focus }: ProprietesDeSaisie) {
  const { meta } = useApplication();
  const sorte = sorteDeFiltre(meta, membre)!;
  const { operateur, valeur } = filtre;
  let saisie: ReactNode = null;
  if (sansValeur(operateur)) saisie = null;
  else if (membre.kind === 'relation') {
    const liens = (Array.isArray(valeur) ? valeur : valeur ? [valeur] : []) as Lien[];
    saisie = <ChoixDeLien multiple={operateur === 'parmi'} cible={membre.target ?? ''} valeur={liens} definir={definir} nom={nom} />;
  } else if (sorte === 'enumeration') {
    const options = (membre.enum ? meta.enums[membre.enum]?.values : undefined)?.map((v) => ({ value: v.code, label: v.label })) ?? [];
    saisie = operateur === 'parmi'
      ? <Select mode="multiple" className="df-liste" options={options} aria-label={nom} placeholder="Choisir…" value={(valeur as string[] | undefined) ?? []} onChange={definir} optionFilterProp="label" />
      : <Select className="df-liste" options={options} aria-label={nom} placeholder="Choisir…" value={(valeur as string | undefined) ?? undefined} onChange={definir} />;
  } else if (sorte === 'booleen') {
    saisie = <Select className="df-liste" aria-label={nom} placeholder="Choisir…" options={[{ value: 'oui', label: 'Oui' }, { value: 'non', label: 'Non' }]} value={valeur === true ? 'oui' : valeur === false ? 'non' : undefined} onChange={(v) => definir(v === 'oui')} />;
  } else if (operateur === 'periode') {
    saisie = <Select className="df-liste" aria-label={nom} placeholder="Choisir…" options={PERIODES.map((p) => ({ value: p.code, label: p.libelle.charAt(0).toUpperCase() + p.libelle.slice(1) }))} value={(valeur as string | undefined) ?? undefined} onChange={definir} />;
  } else if (sorte === 'date') {
    const jour = (v: unknown) => (typeof v === 'string' ? dayjs(v) : null);
    const bornes = (valeur as [string | null, string | null] | undefined) ?? [null, null];
    saisie = operateur === 'entre'
      ? <DatePicker.RangePicker className="df-liste" format="DD/MM/YYYY" allowEmpty={[true, true]} aria-label={nom} placeholder={['du', 'au']} value={[jour(bornes[0]), jour(bornes[1])]} onChange={(b) => definir([b?.[0]?.format('YYYY-MM-DD') ?? null, b?.[1]?.format('YYYY-MM-DD') ?? null])} />
      : <DatePicker className="df-liste" format="DD/MM/YYYY" aria-label={nom} placeholder="jj/mm/aaaa" value={jour(valeur)} onChange={(d) => definir(d?.format('YYYY-MM-DD'))} />;
  } else if (sorte === 'nombre') {
    const bornes = (valeur as [number | null, number | null] | undefined) ?? [null, null];
    const saisir = (v: number | null, garder: (n: number | null) => void, complement = '', invite = '') => <SaisieDeNombre key={complement} valeur={v} garder={garder} nom={`${nom}${complement}`} invite={invite} entier={membre.type === 'integer'} valider={valider} />;
    saisie = operateur === 'entre'
      ? <div className="df-filtre-bornes">{saisir(bornes[0], (n) => definir([n, bornes[1]]), ', minimum', 'minimum')}{saisir(bornes[1], (n) => definir([bornes[0], n]), ', maximum', 'maximum')}</div>
      : saisir((valeur as number | undefined) ?? null, definir);
  } else saisie = <SaisieDeTexte focus={focus} valeur={(valeur as string | undefined) ?? ''} garder={definir} nom={nom} valider={valider} />;
  return saisie;
}

/** Garde une saisie après une courte pause, à la sortie du champ ou sur Entrée : pas une requête par touche. */
function useSaisieDifferee<T>(valeur: T, garder: (v: T) => void): { saisie: T; saisir(v: T): void; finir(): void } {
  const [saisie, setSaisie] = useState(valeur);
  const action = useRef(garder);
  action.current = garder;
  const enAttente = useRef<{ v: T } | null>(null);
  const minuterie = useRef<number | undefined>(undefined);
  const finir = () => {
    window.clearTimeout(minuterie.current);
    if (enAttente.current) { const { v } = enAttente.current; enAttente.current = null; action.current(v); }
  };
  useEffect(() => () => window.clearTimeout(minuterie.current), []);
  return {
    saisie,
    saisir(v) {
      setSaisie(v);
      enAttente.current = { v };
      window.clearTimeout(minuterie.current);
      minuterie.current = window.setTimeout(finir, 350);
    },
    finir,
  };
}

function SaisieDeTexte({ valeur, garder, nom, valider, focus }: { valeur: string; garder(v: string): void; nom: string; valider(): void; focus?: boolean }) {
  const s = useSaisieDifferee(valeur, garder);
  return <Input autoFocus={focus} allowClear aria-label={nom} value={s.saisie} onChange={(e) => s.saisir(e.target.value)} onBlur={s.finir} onPressEnter={() => { s.finir(); if (s.saisie.trim()) valider(); }} />;
}

function SaisieDeNombre({ valeur, garder, nom, invite, entier, valider }: { valeur: number | null; garder(v: number | null): void; nom: string; invite: string; entier: boolean; valider(): void }) {
  const s = useSaisieDifferee<number | null>(valeur, garder);
  return <InputNumber className="df-liste" aria-label={nom} placeholder={invite} decimalSeparator="," precision={entier ? 0 : undefined} controls={false} value={s.saisie} onChange={(v) => s.saisir(typeof v === 'number' ? v : null)} onBlur={s.finir} onPressEnter={() => { s.finir(); if (s.saisie !== null) valider(); }} />;
}
