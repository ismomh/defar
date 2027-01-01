// « Chercher ou agir » (docs/refonte-studio-defar.md, section 4.5) : une seule boîte, ouverte par « / » ou Ctrl+K, pour les
// éléments du modèle, les pages et les actions.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { useQuery } from '@tanstack/react-query';
import { adresseDe } from '../../../../src/studio/adresses.js';
import { appeler } from '../api/client';
import { lectureDe, useWeb } from '../api/etat';
import { useIndex } from '../api/requetes';
import { defaire } from '../api/saisies';
import { sansAccents } from '../atelier/base';
import { Icone, type NomIcone } from '../atelier/Icone';
import { creerMagasin, useMagasin } from '../magasin';
import { basculerMenu } from './Cadre';
import { essayer } from './essai';
import { aller, PAGES } from './route';

const ouverte = creerMagasin(false);
export const ouvrirPalette = () => ouverte.poser(true);

export interface ActionPalette { libelle: string; mots?: string; icone?: NomIcone; faire: () => void; ecrit?: boolean; /** Seulement si l'assistant est offert à cette personne. */ assistant?: boolean }
/** Actions qu'une vue ajoute à la boîte (« Créer un objet »). */
const ACTIONS: ActionPalette[] = [];
export function inscrireActions(...a: ActionPalette[]) { for (const x of a) if (!ACTIONS.some((y) => y.libelle === x.libelle)) ACTIONS.push(x); }
inscrireActions(
  { libelle: 'Essayer l\'application', icone: 'jouer', faire: () => void essayer() },
  { libelle: 'Annuler la dernière saisie', icone: 'annuler', mots: 'défaire', ecrit: true, faire: () => void defaire('annuler') },
  { libelle: 'Refaire la dernière saisie annulée', icone: 'annuler', ecrit: true, faire: () => void defaire('refaire') },
);

const ADRESSES: Record<string, string> = { accueil: '#/', besoin: '#/besoin', anomalies: '#/anomalies', assistant: '#/assistant', propositions: '#/propositions', brouillon: '#/brouillon', bon: '#/bon', livrees: '#/livrees' };
const MODELE = ['objets', 'regles', 'cycles', 'ecrans', 'droits', 'automatismes', 'documents', 'reprises', 'structures', 'parametres', 'application', 'essai', 'scenarios'];

const ICONES: Record<string, NomIcone> = { entite: 'objets', membre: 'objets', enumeration: 'liste', cycle: 'cycles', transition: 'cycles', ecran: 'ecrans', role: 'droits', roleApplicatif: 'droits', regle: 'regles', fonctionnalite: 'regles', parametre: 'parametres', document: 'documents', reprise: 'reprises', scenario: 'scenarios', structure: 'structures' };

interface Ligne { cle: string; /** Garde la boîte ouverte : la ligne change ce qu'elle cherche. */ reste?: boolean; libelle: string; detail?: string; icone: NomIcone; faire: () => void; groupe: string }

function Boite({ fermer }: { fermer: () => void }) {
  const id = useId();
  const w = useWeb();
  const { data: index } = useIndex();
  const [texte, setTexte] = useState('');
  const [demande, setDemande] = useState('');
  // Sorte à laquelle la recherche est restreinte (« Voir les 14 »), le temps de ce texte.
  const [sorte, setSorte] = useState<{ cle: string; libelle: string } | null>(null);
  const [rang, setRang] = useState(0);
  const liste = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const f = sansAccents(texte);
  useEffect(() => { const h = window.setTimeout(() => setDemande(f), 120); return () => window.clearTimeout(h); }, [f]);
  const { data, error } = useQuery({ queryKey: ['recherche', demande, sorte?.cle], queryFn: () => appeler('GET', `/api/modele/recherche?${new URLSearchParams({ q: demande, ...(sorte ? { sorte: sorte.cle } : {}) })}`), enabled: Boolean(demande), placeholderData: (avant) => (demande ? avant : undefined) });
  const module = (nom?: string) => index?.modules.find((m) => m.nom === nom)?.label ?? nom;
  const lignes = useMemo<Ligne[]>(() => {
    const trouve = (t: string) => f.split(' ').every((mot) => sansAccents(t).includes(mot));
    const elements = f ? (data?.resultats ?? []).map((x: any): Ligne | null => {
      const a = x.adresse ?? adresseDe(x);
      const ou = x.sorte === 'membre' ? `champ de ${x.entiteLabel ?? x.entite}` : x.sorte === 'transition' ? `transition de ${x.cycleLabel ?? x.cycle}` : null;
      return a ? { cle: a, groupe: (data.groupes ?? []).find((g: any) => g.sorte === x.sorte)?.libelle ?? 'Éléments', libelle: x.label, detail: [ou, x.module ? module(x.module) : 'application'].filter(Boolean).join(' · '), icone: ICONES[x.sorte] ?? 'objets', faire: () => aller(a) } : null;
    }).filter(Boolean) : [];
    if (sorte) return elements as Ligne[];
    for (const g of f ? data?.groupes ?? [] : []) {
      if (g.nombre <= g.montres) continue;
      const dernier = elements.findLastIndex((l: Ligne | null) => l?.groupe === g.libelle);
      if (dernier >= 0) elements.splice(dernier + 1, 0, { cle: `sorte:${g.sorte}`, groupe: g.libelle, libelle: `Voir les ${g.nombre}`, icone: 'bas', reste: true, faire: () => setSorte({ cle: g.sorte, libelle: g.libelle }) });
    }
    const pages = [...Object.entries(ADRESSES), ...MODELE.map((v) => [v, `#/modele/${v}`])].filter(([v]) => trouve(PAGES[v])).map(([v, a]): Ligne => ({ cle: `page:${v}`, groupe: 'Pages', libelle: PAGES[v], icone: 'ouvrir', faire: () => aller(a) }));
    const lecture = Boolean(lectureDe(w));
    const actions = ACTIONS.filter((a) => !(a.ecrit && lecture) && !(a.assistant && w && !w.assistant) && trouve(`${a.libelle} ${a.mots ?? ''}`)).map((a): Ligne => ({ cle: `action:${a.libelle}`, groupe: 'Actions', libelle: a.libelle, icone: a.icone ?? 'plus', faire: a.faire }));
    return f ? [...elements, ...actions, ...pages] as Ligne[] : [...actions, ...pages];
  }, [f, data, index, w, sorte]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setRang(0), [f, data]);
  useEffect(() => { liste.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [rang]);
  const choisir = (l?: Ligne) => { if (!l) return; if (l.reste) { l.faire(); champ.current?.focus(); return; } fermer(); requestAnimationFrame(l.faire); };
  const clavier = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setRang((r) => (lignes.length ? (r + (e.key === 'ArrowDown' ? 1 : -1) + lignes.length) % lignes.length : 0)); }
    if (e.key === 'Enter') { e.preventDefault(); choisir(lignes[rang]); }
  };
  const groupes = [...new Set(lignes.map((l) => l.groupe))];
  return (
    <>
      <div className="palette-champ"><Icone nom="chercher" />{sorte && <button type="button" className="palette-sorte" aria-label={`${sorte.libelle} seulement : chercher partout`} onClick={() => { setSorte(null); champ.current?.focus(); }}>{sorte.libelle}<Icone nom="fermer" taille={12} /></button>}<input ref={champ} autoFocus role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={lignes[rang] ? `${id}-${rang}` : undefined} aria-label="Chercher un élément, une page ou une action" placeholder="Chercher un élément, une page ou une action" value={texte} onChange={(e) => { setTexte(e.target.value); if (!e.target.value) setSorte(null); }} onKeyDown={clavier} autoComplete="off" spellCheck={false} /></div>
      <div className="palette-liste" role="listbox" id={id} aria-label="Résultats" ref={liste}>
        {groupes.map((g) => (
          <div key={g} role="group" aria-label={g}><p className="palette-groupe" aria-hidden="true">{g}</p>
            {lignes.map((l, i) => l.groupe === g && (
              <div key={l.cle} id={`${id}-${i}`} role="option" aria-selected={i === rang} className="palette-ligne" onPointerMove={() => setRang(i)} onClick={() => choisir(l)}><Icone nom={l.icone} taille={16} /><span>{l.libelle}</span>{l.detail && <small>{l.detail}</small>}</div>
            ))}</div>
        ))}
      </div>
      <p className="palette-pied" role="status">{error ? `Recherche impossible : ${(error as Error).message}` : !lignes.length ? (demande === f && data ? `Rien ne correspond à « ${texte.trim()} ».` : 'Recherche…') : data?.total > (data?.resultats?.length ?? 0) && f ? `${data.total} éléments correspondent ; précisez pour voir les autres.` : 'Flèches pour choisir, Entrée pour ouvrir, Échap pour fermer'}</p>
    </>
  );
}

export function Palette() {
  const o = useMagasin(ouverte);
  useEffect(() => {
    const f = (e: globalThis.KeyboardEvent) => {
      const a = e.target as HTMLElement;
      const dansUnChamp = a.matches?.('input, textarea, select, [contenteditable="true"]');
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !dansUnChamp && !e.ctrlKey && !e.metaKey && !e.altKey)) { e.preventDefault(); ouverte.poser(true); return; }
      if (e.key === '\\' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); basculerMenu(); return; }
      // Ctrl ou Cmd+Z, hors d'un champ : la dernière saisie directe du brouillon ; avec Maj, on la refait.
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !dansUnChamp && !document.querySelector('.voile')) { e.preventDefault(); void defaire(e.shiftKey ? 'refaire' : 'annuler'); }
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, []);
  if (!o) return null;
  const fermer = () => ouverte.poser(false);
  return <ModalOverlay isOpen isDismissable onOpenChange={(x) => { if (!x) fermer(); }} className="voile est-haut"><Modal className="fenetre est-palette"><Dialog aria-label="Chercher ou agir"><Boite fermer={fermer} /></Dialog></Modal></ModalOverlay>;
}
