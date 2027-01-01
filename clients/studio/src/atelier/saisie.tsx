// Saisie directe dans une fiche (docs/refonte-studio-defar.md, sections 4.3 et 4.5) : propriétés modifiées sur place,
// formulaires de création, confirmation d'une suppression avec sa conséquence. La vue donne l'opération ; l'envoi, le
// refus et le message sont les mêmes partout.
import { createContext, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { adresseDe } from '../../../../src/studio/adresses.js';
import { lectureDe, useWeb } from '../api/etat';
import { useConversation } from '../api/requetes';
import { defaire, figer, Refus, saisir, saisirABlanc, statut, type AFaire, type Reponse } from '../api/saisies';
import type { Anomalie, Element, Operation, ProjetWeb } from '../api/types';
import { aller, noterEnCours } from '../cadre/route';
import { creerMagasin, useMagasin } from '../magasin';
import { Bouton, BoutonIcone, Ligne, pluriel } from './base';
import { Case, ChampChoix, ChampEtiquettes, ChampTexte, Interrupteur, lireTexte, type Option, type TypeTexte } from './champs';
import { Icone } from './Icone';

/** Élément dont la fiche ou le panneau est ouvert : celui que gardent les saisies de ses champs. */
export const ContexteElement = createContext<Element | null>(null);
export function useElement(): Element {
  const e = useContext(ContexteElement);
  if (!e) throw new Error('champ de saisie hors d\'une fiche');
  return e;
}

/** Pourquoi cette personne ne peut pas écrire (droit, projet archivé, main d'une autre), en une phrase, ou null. */
export function phraseDeLecture(w: ProjetWeb | null): string | null {
  const raison = lectureDe(w);
  if (raison === 'retire') return 'Vous n\'êtes plus membre de ce projet.';
  if (raison === 'archive') return 'Ce projet est archivé.';
  if (raison === 'lecteur') return 'Votre droit sur ce projet est Lecteur.';
  return raison === 'main' ? `${w!.main!.nom} modifie ce projet.` : null;
}
/** Pourquoi rien ne se modifie en ce moment, en une phrase, ou null. */
export function useLecture(): string | null {
  const w = useWeb();
  const { data } = useConversation();
  const raison = phraseDeLecture(w);
  if (raison) return raison;
  const c = data?.conversation;
  return c?.statut === 'en cours' && c.mode !== 'discuter' ? 'L\'assistant prépare des changements : vos saisies reprendront à la fin.' : null;
}

// ---- Propriétés modifiées sur place ------------------------------------------------------------------------------

interface PropsPropriete {
  label: string;
  aide?: ReactNode;
  valeur: any;
  /** Opération d'une valeur ; sans elle, la propriété se lit seulement. */
  op?: (v: any) => AFaire;
  type?: TypeTexte | 'choix' | 'etiquettes' | 'bascule';
  options?: Option[];
  vide?: string;
  requis?: boolean;
  motif?: string;
  messageMotif?: string;
  invite?: string;
  /** Champ seul, son libellé gardé pour les lecteurs d'écran (case d'un tableau, titre). */
  seul?: boolean;
  ajouter?: string;
  /** Ce qui se passe après une saisie écrite (ouvrir l'élément renommé…). */
  apres?: (r: Reponse, v: any) => void;
}

/** Une propriété de la fiche ouverte : elle se lit comme un texte et s'enregistre à la sortie du champ. */
export function Propriete({ label, aide, valeur, op, type = 'texte', options = [], vide, requis, motif, messageMotif, invite, seul, ajouter, apres }: PropsPropriete) {
  const element = useElement();
  const fermee = useLecture();
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  // Un choix se montre fait dès le geste, et revient en arrière si le serveur le refuse.
  const [attente, setAttente] = useState<{ v: any } | null>(null);
  const lecture = !op || Boolean(fermee);
  const [gardee, setGardee] = useState(0);
  const envoyer = async (v: any) => {
    setErreur(null);
    setOccupe(true);
    try {
      const r = await saisir(element, op!(v), { libelle: label, valeur: typeof v === 'object' ? JSON.stringify(v) : String(v ?? '') });
      apres?.(r, v);
    } catch (e) {
      setErreur((e as Error).message);
      // Main reprise : la saisie est gardée en tête de page (cadre/Avis.tsx), et le champ montre le brouillon.
      if ((e as Refus).code === 'main-prise') { setErreur(null); setGardee((n) => n + 1); }
    } finally { setOccupe(false); setAttente(null); }
  };
  const choisir = (v: any) => { setAttente({ v }); void envoyer(v); };
  const montree = attente ? attente.v : valeur;
  const commun = { label, labelCache: true, erreur, lecture, discret: true, aide: seul ? aide : undefined };
  let champ: ReactNode;
  if (type === 'choix') champ = <ChampChoix {...commun} valeur={montree ?? null} options={options} vide={vide} changer={choisir} />;
  else if (type === 'etiquettes') champ = <ChampEtiquettes {...commun} valeurs={montree ?? []} options={options} vide={vide} ajouter={ajouter} changer={choisir} />;
  else if (type === 'bascule') champ = <Interrupteur {...commun} valeur={Boolean(montree)} changer={choisir} />;
  else {
    champ = (
      <ChampTexte key={gardee} {...commun} type={type} valeur={valeur === null || valeur === undefined ? '' : String(valeur)} invite={lecture ? undefined : invite ?? vide} occupe={occupe}
        valider={(brut) => { const lu = lireTexte(brut, { type, requis, motif, messageMotif }); if (lu.erreur) { setErreur(lu.erreur); return; } if (lu.valeur === (valeur ?? null)) { setErreur(null); return; } void envoyer(lu.valeur); }} />
    );
  }
  return seul ? <>{champ}</> : <Ligne label={label} aide={aide}>{champ}</Ligne>;
}

/** Geste direct, sans confirmation (monter une étape, retirer une étiquette) : rend une fonction prête pour un bouton. */
export function useSaisie(element: Element) {
  const [occupe, setOccupe] = useState(false);
  return { occupe, saisir: async (op: AFaire) => { setOccupe(true); try { return await saisir(element, op); } catch { return null; } finally { setOccupe(false); } } };
}

// ---- Formulaire --------------------------------------------------------------------------------------------------

interface PropsFormulaire<V> {
  titre?: ReactNode;
  /** Ce qu'on perdrait à quitter la page (« Nouvel attribut »). */
  sujet: string;
  element: Element;
  depart: V;
  children: (p: { v: V; poser: (partie: Partial<V>) => void; erreurs: Record<string, string> }) => ReactNode;
  /** Contrôles faits sur place : message par champ. */
  controler?: (v: V) => Record<string, string | null | undefined>;
  op: (v: V) => AFaire;
  /** Envoi qui n'est pas une saisie directe (préparer une proposition) : rend vrai s'il s'en est chargé. */
  envoyer?: (v: V) => Promise<boolean>;
  bouton?: ReactNode | ((v: V) => ReactNode);
  fermer: () => void;
  /** Élément créé, ouvert après l'enregistrement. */
  ouvrir?: (v: V, r: Reponse) => Element | null | undefined;
  apres?: (v: V, r: Reponse) => void;
  /** Le formulaire reste ouvert et se vide : ajouter plusieurs éléments à la suite. */
  enchainer?: string;
  /** Ce que l'élément suivant reprend du précédent, quand on enchaîne. */
  reprendre?: (v: V) => Partial<V>;
}

/** Formulaire court d'une création : le minimum, le reste se règle ensuite sur la fiche. */
export function Formulaire<V extends Record<string, any>>({ titre, sujet, element, depart, children, controler, op, envoyer, bouton = 'Ajouter', fermer, ouvrir, apres, enchainer, reprendre }: PropsFormulaire<V>) {
  const cle = useId();
  const [base, setBase] = useState(depart);
  const [v, setV] = useState(depart);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [tour, setTour] = useState(0);
  const zone = useRef<HTMLFormElement>(null);
  const fermee = useLecture();
  const modifie = JSON.stringify(v) !== JSON.stringify(base);
  useEffect(() => { noterEnCours(cle, modifie ? sujet : null); return () => noterEnCours(cle, null); }, [cle, modifie, sujet]);
  useEffect(() => { zone.current?.querySelector<HTMLElement>('input, select, textarea, button.champ-controle')?.focus(); }, [tour]);
  const enregistrer = async (suivant: boolean) => {
    if (occupe) return;
    const fautes = Object.fromEntries(Object.entries(controler?.(v) ?? {}).filter(([, m]) => m)) as Record<string, string>;
    setErreurs(fautes);
    if (Object.keys(fautes).length) { setRefus('Corrigez les champs signalés : rien n\'est enregistré.'); requestAnimationFrame(() => zone.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] :is(input, button)')?.focus()); return; }
    setRefus(null);
    setOccupe(true);
    try {
      if (await envoyer?.(v)) { noterEnCours(cle, null); fermer(); return; }
      const r = await saisir(element, op(v), { libelle: sujet, valeur: Object.values(v).filter((x) => typeof x === 'string' && x).join(', ') });
      noterEnCours(cle, null);
      apres?.(v, r);
      if (suivant) { const suite = { ...depart, ...reprendre?.(v) }; setBase(suite); setV(suite); setTour((n) => n + 1); return; }
      const cree = ouvrir?.(v, r);
      fermer();
      const vers = cree && adresseDe(cree);
      if (vers) aller(vers);
    } catch (e) {
      const champ = e instanceof Refus ? e.champ : null;
      if (champ && champ in v) setErreurs({ [champ]: (e as Error).message });
      setRefus((e as Error).message);
    } finally { setOccupe(false); }
  };
  return (
    <form ref={zone} className="formulaire" aria-label={sujet} noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void enregistrer(false); }} onKeyDown={(e) => { if (e.key === 'Escape' && !modifie && !e.defaultPrevented) { e.stopPropagation(); fermer(); } }}>
      {titre && <h3>{titre}</h3>}
      <div className="formulaire-champs" key={tour}>{children({ v, poser: (partie) => setV((avant) => ({ ...avant, ...partie })), erreurs })}</div>
      <p className="formulaire-refus" role="status">{refus ?? fermee ?? ''}</p>
      <div className="gestes">
        <Bouton type="submit" variante="principal" empeche={fermee} isPending={occupe}>{typeof bouton === 'function' ? bouton(v) : bouton}</Bouton>
        {enchainer && <Bouton onPress={() => void enregistrer(true)} empeche={fermee}>{enchainer}</Bouton>}
        <Bouton variante="nu" onPress={() => { noterEnCours(cle, null); fermer(); }}>Annuler</Bouton>
      </div>
    </form>
  );
}

// ---- Confirmation ------------------------------------------------------------------------------------------------

export interface AConfirmer {
  titre: string;
  verbe?: string;
  /** Ce qu'il faut savoir avant, en plus des conséquences calculées. */
  note?: ReactNode;
  element?: Element;
  op?: AFaire;
  cible?: Element;
  sansUtilise?: boolean;
  /** La note dit déjà ce qui change : pas de résumé des opérations. */
  sansResumes?: boolean;
  /** Geste sans opération (abandonner un brouillon…). */
  faire?: () => Promise<unknown> | unknown;
  /** Où aller une fois le geste fait. */
  vers?: string;
  /** Ce que fait la page une fois le geste fait. */
  apres?: () => void;
  danger?: boolean;
}
interface Ouverte extends AConfirmer { bilan: Reponse | null; refus: string | null; figee: { operation: Operation; suite: Operation[] | null } | null; prete: boolean }
const ouverte = creerMagasin<Ouverte | null>(null);

/** Demande confirmation. Une opération est d'abord jouée à blanc, et la conséquence est dite en chiffres. */
export async function confirmer(geste: AConfirmer) {
  let refus: string | null = null;
  let figee: Ouverte['figee'] = null;
  if (geste.op && geste.element) { try { figee = figer(geste.op, geste.element); } catch (e) { refus = (e as Error).message; } }
  ouverte.poser({ ...geste, bilan: null, refus, figee, prete: !figee });
  if (!figee) return;
  let bilan: Reponse | null = null;
  try { bilan = await saisirABlanc(geste.element!, figee.operation, geste.cible, figee.suite); } catch (e) { refus = (e as Error).message; }
  ouverte.poser((o) => (o?.figee === figee ? { ...o!, bilan, refus, prete: true } : o));
}

const LIEUX: Record<string, string> = { scenario: 'scénario', ecran: 'écran', regle: 'règle', document: 'document', entite: 'objet', cycle: 'cycle' };
/** Où sont les références à corriger : « (2 scénarios, 1 écran) ». */
function ou(fautes: Anomalie[]): string {
  const vus = new Map<string, Set<string>>();
  for (const a of fautes) { const s = a.element?.sorte; if (s && LIEUX[s]) vus.set(s, (vus.get(s) ?? new Set()).add(adresseDe(a.element!) ?? '')); }
  return vus.size ? ` (${[...vus].map(([s, e]) => pluriel(e.size, LIEUX[s]!)).join(', ')})` : '';
}

/** « Retirer aussi ce qui le montre : écrans « X » et « Y », jeu d'essai ». */
function phraseDuMenage(lieux: { sorte: string; titre?: string }[]): string {
  const parSorte = new Map<string, string[]>();
  for (const l of lieux) { const t = parSorte.get(l.sorte) ?? []; if (l.titre) t.push(`«\u00a0${l.titre}\u00a0»`); parSorte.set(l.sorte, t); }
  const dits = [...parSorte].map(([sorte, titres]) => (!titres.length ? sorte : titres.length > 3 ? pluriel(titres.length, sorte) : `${sorte}${titres.length > 1 ? 's' : ''} ${titres.join(', ')}`));
  return `Retirer aussi ce qui s'en sert : ${dits.join(' ; ')}`;
}

/** Fenêtre de confirmation, posée une fois dans le cadre. */
export function Confirmation() {
  const o = useMagasin(ouverte);
  const [occupe, setOccupe] = useState(false);
  const [menage, setMenage] = useState(true);
  if (!o) return null;
  const fermer = () => { setMenage(true); ouverte.poser(null); };
  const retire = (menage && o.bilan?.menage?.operations) || null;
  const valider = async () => {
    setOccupe(true);
    try {
      const suite = [...(o.figee?.suite ?? []), ...(retire ?? [])];
      if (o.figee) await saisir(o.element!, suite.length ? { operations: [o.figee.operation, ...suite] } : o.figee.operation);
      else await o.faire?.();
      fermer();
      o.apres?.();
      if (o.vers) aller(o.vers);
    } catch (e) { ouverte.poser({ ...o, refus: (e as Error).message }); } finally { setOccupe(false); }
  };
  const b = o.bilan;
  const fautes = retire ? b!.menage!.restent : (b?.introduites ?? []).filter((a) => a.gravite === 'erreur');
  const erreurs = fautes.length;
  const consequences = [
    b?.utilisePar && !o.sansUtilise && b.utilisePar.texte,
    erreurs > 0 && `${pluriel(erreurs, 'référence restera', 'références resteront')} à corriger${ou(fautes)} : ${erreurs > 1 ? 'elles deviendront des anomalies' : 'elle deviendra une anomalie'} du brouillon`,
    b?.horsSurfaces && `${b.horsSurfaces.texte}.`,
    ...(o.sansResumes ? [] : b?.resumes ?? []).slice(0, 4),
  ].filter(Boolean) as string[];
  return (
    <ModalOverlay isOpen onOpenChange={(v) => { if (!v) fermer(); }} className="voile" isDismissable>
      <Modal className="fenetre"><Dialog role="alertdialog" className="fenetre-contenu">
        <Heading slot="title">{o.titre}</Heading>
        {o.note && <div>{o.note}</div>}
        {o.refus ? <p className="formulaire-refus est-faute" role="alert">{o.refus}</p>
          : !o.prete ? <p className="aide" role="status">Calcul de ce qui serait touché…</p>
            : consequences.length ? <ul className="consequences">{consequences.map((t) => <li key={t}>{t}</li>)}</ul> : o.figee && !o.sansResumes && <p className="aide">Rien d'autre ne change.</p>}
        {!o.refus && o.prete && b?.menage && <Case label={phraseDuMenage(b.menage.lieux)} valeur={menage} changer={setMenage} />}
        <div className="gestes est-fin">
          <Bouton autoFocus onPress={fermer}>Annuler</Bouton>
          {!(o.refus && o.figee && !b) && <Bouton variante={o.danger === false ? 'principal' : 'danger'} onPress={() => void valider()} isDisabled={!o.prete} isPending={occupe}>{o.verbe ?? 'Supprimer'}</Bouton>}
        </div>
      </Dialog></Modal>
    </ModalOverlay>
  );
}

/** Fenêtre ordinaire, pour un formulaire qui ne tient pas dans la page. */
export function Fenetre({ titre, fermer, children, large }: { titre: string; fermer: () => void; children: ReactNode; large?: boolean }) {
  return (
    <ModalOverlay isOpen onOpenChange={(v) => { if (!v) fermer(); }} className="voile">
      <Modal className={`fenetre${large ? ' est-large' : ''}`}><Dialog className="fenetre-contenu">
        <div className="fenetre-tete"><Heading slot="title">{titre}</Heading><BoutonIcone nom="Fermer" icone="fermer" onPress={fermer} /></div>
        {children}
      </Dialog></Modal>
    </ModalOverlay>
  );
}

// ---- État de la dernière saisie -----------------------------------------------------------------------------------

/** « Enregistré dans le brouillon · Annuler », au même endroit de toutes les pages. */
export function EtatSaisie() {
  const s = useMagasin(statut);
  // Un succès se retire de lui-même ; un refus reste jusqu'à ce qu'on le ferme ou qu'on saisisse de nouveau.
  useEffect(() => {
    if (!s || !['ecrit', 'info'].includes(s.etat)) return undefined;
    const h = window.setTimeout(() => { if (statut.lire() === s) statut.poser(null); }, 12_000);
    return () => window.clearTimeout(h);
  }, [s]);
  return (
    <div className="etat-saisie-zone" role="status" aria-live="polite">
      {s && (
        <div className={`etat-saisie est-${s.etat}`} data-etat-saisie={s.etat}>
          {s.etat === 'ecrit' && <Icone nom="coche" taille={14} />}{(s.etat === 'refus' || s.etat === 'attention') && <Icone nom="anomalies" taille={14} />}
          <p>{s.texte}{s.liens?.map((l) => <a key={l.href + l.libelle} href={l.href}>{l.libelle}</a>)}</p>
          {s.annulable && <Bouton petit variante="nu" onPress={() => void defaire('annuler')}>Annuler</Bouton>}
          {s.etat !== 'encours' && <BoutonIcone petit nom="Fermer" icone="fermer" onPress={() => statut.poser(null)} />}
        </div>
      )}
    </div>
  );
}
