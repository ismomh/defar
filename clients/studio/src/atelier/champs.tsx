// Champs du studio (docs/refonte-studio-defar.md, sections 4.3 et 4.6) : « lire d'abord, modifier sur place ». Un champ
// d'une fiche a l'allure d'un texte ; son contour paraît au survol et au focus. Il s'enregistre à sa sortie, sauf s'il
// appartient à un formulaire, qui s'enregistre par son bouton.
import { useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button, Checkbox, ComboBox, ComboBoxStateContext, FieldError, Input, Label, ListBox, ListBoxItem, Popover, Select, SelectValue, Switch, Tag, TagGroup, TagList, Text } from 'react-aria-components';
import { Icone } from './Icone';
import { sansAccents } from './base';

export interface Option { valeur: any; libelle: string; detail?: string }
interface Commun {
  label: ReactNode;
  /** Nom pour un lecteur d'écran quand le libellé est déjà écrit à côté (ligne d'une fiche). */
  labelCache?: boolean;
  aide?: ReactNode;
  erreur?: string | null;
  requis?: boolean;
  lecture?: boolean;
  /** Champ d'une fiche : sans contour au repos. */
  discret?: boolean;
  nom?: string;
  focus?: boolean;
}

/** « titre » : une seule ligne de texte, montrée sur plusieurs quand elle est longue. */
export type TypeTexte = 'texte' | 'titre' | 'zone' | 'nombre' | 'date' | 'heure' | 'dateHeure';
const NATIFS: Partial<Record<TypeTexte, { type: string; forme: RegExp }>> = {
  date: { type: 'date', forme: /^\d{4}-\d{2}-\d{2}$/ },
  heure: { type: 'time', forme: /^\d{2}:\d{2}$/ },
  dateHeure: { type: 'datetime-local', forme: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/ },
};

/** Lit un texte tapé selon son type : { valeur } ou { erreur }. Un champ vidé vaut null. */
export function lireTexte(brut: string, { type = 'texte', requis, motif, messageMotif, videRefuse }: { type?: TypeTexte; requis?: boolean; motif?: string; messageMotif?: string; videRefuse?: boolean }): { valeur?: any; erreur?: string } {
  const t = brut.trim();
  if (!t) return requis || videRefuse ? { erreur: 'Ce champ est obligatoire.' } : { valeur: null };
  if (type === 'nombre') { const n = Number(t.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? { valeur: n } : { erreur: 'Saisissez un nombre.' }; }
  if (motif && !new RegExp(motif).test(t)) return { erreur: messageMotif ?? 'Forme incorrecte.' };
  return { valeur: t };
}

/** Enveloppe d'un champ écrit à la main (texte) : libellé, aide et erreur reliés au contrôle. */
function useLiens({ aide, erreur }: { aide?: ReactNode; erreur?: string | null }) {
  const id = useId();
  return { id, decrit: [erreur ? `${id}-e` : '', aide ? `${id}-a` : ''].filter(Boolean).join(' ') || undefined };
}

export interface PropsTexte extends Commun {
  valeur: string;
  changer?: (v: string) => void;
  /** Enregistre à la sortie du champ (ou par Entrée) ; Échap rend la valeur d'avant. */
  valider?: (v: string) => void;
  type?: TypeTexte;
  invite?: string;
  occupe?: boolean;
}
export function ChampTexte({ label, labelCache, aide, erreur, requis, lecture, discret, nom, focus, valeur, changer, valider, type = 'texte', invite, occupe }: PropsTexte) {
  const { id, decrit } = useLiens({ aide, erreur });
  const [texte, setTexte] = useState(valeur);
  const controle = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const annule = useRef(false);
  const vue = useRef(valeur);
  // La valeur du serveur remplace le texte affiché, sauf sous une saisie en cours ou refusée.
  useEffect(() => {
    if (vue.current === valeur) return;
    setTexte((t) => (t === vue.current || (document.activeElement !== controle.current && !erreur) ? valeur : t));
    vue.current = valeur;
  }, [valeur, erreur]);
  // Le champ se ferme pendant qu'on y écrit (main reprise, assistant au travail) : l'envoi part, et son refus garde le texte.
  const ouvert = useRef(!lecture);
  useEffect(() => {
    const ferme = ouvert.current && lecture;
    ouvert.current = !lecture;
    if (ferme && valider && texte !== valeur) valider(texte);
  }, [lecture]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (focus) controle.current?.focus(); }, [focus]);
  const natif = NATIFS[type];
  const props = {
    id, ref: controle, name: nom, value: texte, readOnly: lecture, required: requis, placeholder: invite,
    'aria-invalid': erreur ? true : undefined, 'aria-describedby': decrit, 'aria-busy': occupe || undefined,
    className: 'champ-controle', autoComplete: 'off',
    onChange: (e: { target: { value: string } }) => { const v = type === 'titre' ? e.target.value.replace(/\s*\n\s*/g, ' ') : e.target.value; setTexte(v); changer?.(v); },
    onBlur: () => { if (annule.current) { annule.current = false; return; } if (valider && !lecture && (texte !== valeur || erreur)) valider(texte); },
    onKeyDown: (e: KeyboardEvent) => {
      if (!valider) return;
      if (e.key === 'Enter' && (type !== 'zone' || e.ctrlKey || e.metaKey)) { e.preventDefault(); controle.current?.blur(); }
      if (e.key === 'Escape' && texte !== valeur) { e.preventDefault(); e.stopPropagation(); annule.current = true; setTexte(valeur); controle.current?.blur(); }
    },
  };
  return (
    <div className={`champ${discret ? ' est-discret' : ''}`}>
      <label htmlFor={id} className={labelCache ? 'sr' : 'champ-label'}>{label}{requis && !labelCache && <span className="champ-requis"> (obligatoire)</span>}</label>
      {type === 'zone' || type === 'titre' ? <textarea rows={discret ? 1 : 3} {...props} /> : <input {...props} type={natif && (!texte || natif.forme.test(texte)) ? natif.type : 'text'} inputMode={type === 'nombre' ? 'decimal' : undefined} />}
      {aide && <p id={`${id}-a`} className="aide">{aide}</p>}
      {erreur && <p id={`${id}-e`} className="champ-erreur" role="alert">{erreur}</p>}
    </div>
  );
}

const SEUIL_RECHERCHE = 20;
const cle = (o: Option) => (o.valeur !== null && typeof o.valeur === 'object' ? JSON.stringify(o.valeur) : String(o.valeur));
const memeValeur = (a: any, b: any) => (a !== null && typeof a === 'object' ? JSON.stringify(a) === JSON.stringify(b) : a === b);
const lignesDeListe = (o: Option & { id: string }) => <ListBoxItem id={o.id} textValue={o.libelle} className="liste-choix-ligne">{({ isSelected }) => <><span>{o.libelle}{o.detail && <small>{o.detail}</small>}</span>{isSelected && <Icone nom="coche" taille={14} />}</>}</ListBoxItem>;

export interface PropsChoix extends Commun {
  valeur: any;
  options: Option[];
  changer: (v: any) => void;
  /** Choix vide, avec son texte (« Aucun ») ; sans lui, un choix fait ne se retire pas. */
  vide?: string;
}
/** Choix dans une liste ; au-delà de vingt, on y cherche en tapant. */
export function ChampChoix({ label, labelCache, aide, erreur, requis, lecture, discret, nom, focus, valeur, options, changer, vide }: PropsChoix) {
  const tous = vide ? [{ valeur: null, libelle: vide }, ...options] : options;
  const choisi = tous.find((o) => memeValeur(o.valeur, valeur ?? null));
  const items = tous.map((o) => ({ ...o, id: cle(o) }));
  const classe = `champ${discret ? ' est-discret' : ''}`;
  const poser = (k: unknown) => { const o = items.find((x) => x.id === k); if (!o) return; choixFait = true; if (!memeValeur(o.valeur, valeur ?? null)) changer(o.valeur); };
  const autour = (
    <>
      {aide && <Text slot="description" className="aide">{aide}</Text>}
      {erreur && <FieldError className="champ-erreur">{erreur}</FieldError>}
    </>
  );
  const nomme = <Label className={labelCache ? 'sr' : 'champ-label'}>{label}{requis && !labelCache && <span className="champ-requis"> (obligatoire)</span>}</Label>;
  if (lecture) return <div className={classe}><span className={labelCache ? 'sr' : 'champ-label'}>{label}</span><p className="champ-lu">{choisi?.libelle ?? '—'}</p></div>;
  if (tous.length > SEUIL_RECHERCHE) {
    return (
      <ComboBox className={classe} name={nom} autoFocus={focus} selectedKey={choisi ? cle(choisi) : null} onSelectionChange={poser} isInvalid={Boolean(erreur)} defaultItems={items} defaultFilter={(t, f) => sansAccents(t).includes(sansAccents(f))} menuTrigger="focus">
        {nomme}
        <div className="champ-controle est-choix"><SaisieDeListe placeholder={choisi?.libelle} /><Button aria-label="Ouvrir la liste"><Icone nom="bas" taille={14} /></Button></div>
        {autour}
        <Popover className="surface-flottante"><ListBox className="liste-choix" renderEmptyState={() => <p className="aide">Aucun choix ne correspond.</p>}>{lignesDeListe}</ListBox></Popover>
      </ComboBox>
    );
  }
  return (
    <Select className={classe} name={nom} autoFocus={focus} selectedKey={choisi ? cle(choisi) : null} onSelectionChange={poser} isInvalid={Boolean(erreur)} placeholder="Choisir…">
      {nomme}
      <Button className="champ-controle est-choix"><SelectValue>{({ defaultChildren, isPlaceholder }) => (isPlaceholder ? defaultChildren : choisi?.libelle)}</SelectValue><Icone nom="bas" taille={14} /></Button>
      {autour}
      <Popover className="surface-flottante"><ListBox className="liste-choix" items={items}>{lignesDeListe}</ListBox></Popover>
    </Select>
  );
}

export interface PropsEtiquettes extends Commun { valeurs: any[]; options: Option[]; changer: (v: any[]) => void; ajouter?: string; vide?: string }
/** Dernier geste qui referme une liste : la page défilée à la main, un clic ailleurs, une touche de sortie ou de choix. */
const TOUCHES_DE_FIN = new Set(['Escape', 'Enter', 'Tab']);
let dernierGeste = { quand: 0, cible: null as EventTarget | null };
const noterGeste = (ev: Event) => {
  const touche = 'key' in ev ? String(ev.key) : null;
  if (touche === null) dernierGeste = { quand: ev.timeStamp, cible: ev.target };
  else if (TOUCHES_DE_FIN.has(touche)) dernierGeste = { quand: ev.timeStamp, cible: null };
};
if (typeof window !== 'undefined') for (const t of ['wheel', 'touchmove', 'pointerdown', 'pointerup', 'click', 'keydown']) window.addEventListener(t, noterGeste, { capture: true, passive: true });
/** Au-delà, une fermeture ne vient plus de ce geste. */
const DELAI_GESTE = 500;
/** Un choix vient d'être fait dans la liste ouverte : elle se referme pour de bon, même si l'affichage tarde plus que le délai. */
let choixFait = false;

/**
 * Le champ d'une liste ouverte au focus. Un clic la rouvre si un défilement l'a refermée alors que le champ garde le
 * focus. Et quand la page se redessine sous elle (une saisie qui vient d'être enregistrée), elle se rouvre d'elle-même,
 * avec ce qu'on y avait tapé.
 */
function SaisieDeListe({ placeholder }: { placeholder?: string }) {
  const liste = useContext(ComboBoxStateContext);
  const champ = useRef<HTMLInputElement>(null);
  const avant = useRef({ ouverte: false, texte: '' });
  const ouverte = Boolean(liste?.isOpen);
  const texte = liste?.inputValue ?? '';
  useEffect(() => {
    const a = avant.current;
    avant.current = { ouverte, texte };
    if (ouverte && !a.ouverte) choixFait = false;
    if (!liste || ouverte || !a.ouverte || choixFait || document.activeElement !== champ.current) return;
    if (dernierGeste.cible !== champ.current && performance.now() - dernierGeste.quand < DELAI_GESTE) return;
    liste.setInputValue(a.texte);
    liste.open(null, 'manual');
  }, [ouverte, texte]);
  return <Input ref={champ} placeholder={placeholder} onClick={() => { if (!liste?.isOpen) liste?.open(null, 'focus'); }} />;
}

/** Plusieurs choix : on voit ceux qui sont faits, on cherche pour en ajouter. Remplace les listes de cases. */
export function ChampEtiquettes({ label, labelCache, aide, erreur, lecture, discret, valeurs, options, changer, ajouter = 'Ajouter…', vide = 'Aucun' }: PropsEtiquettes) {
  const [frappe, setFrappe] = useState('');
  // La liste ne se referme que si son choix change : il passe par l'étiquette ajoutée, puis redevient vide.
  const [pris, setPris] = useState<string | null>(null);
  useEffect(() => { if (pris !== null) setPris(null); }, [pris]);
  const faits = valeurs.map((v) => options.find((o) => memeValeur(o.valeur, v)) ?? { valeur: v, libelle: String(v) });
  const restants = options.filter((o) => !valeurs.some((v) => memeValeur(v, o.valeur))).map((o) => ({ ...o, id: cle(o) }));
  const texte = typeof label === 'string' ? label : undefined;
  const { id, decrit } = useLiens({ aide, erreur });
  return (
    <div className={`champ${discret ? ' est-discret' : ''}`}>
      <span id={id} className={labelCache ? 'sr' : 'champ-label'}>{label}</span>
      <div className="etiquettes">
        {faits.length ? (
          <TagGroup aria-labelledby={id} onRemove={lecture ? undefined : (cles) => changer(valeurs.filter((v) => !cles.has(cle({ valeur: v, libelle: '' }))))}>
            <TagList className="etiquettes-liste">{faits.map((o) => <Tag key={cle(o)} id={cle(o)} textValue={o.libelle} className="etiquette">{o.libelle}{!lecture && <Button slot="remove" aria-label={`Retirer ${o.libelle}`}><Icone nom="fermer" taille={12} /></Button>}</Tag>)}</TagList>
          </TagGroup>
        ) : <span className="etiquettes-vide">{vide}</span>}
        {!lecture && restants.length > 0 && (
          <ComboBox aria-label={`${ajouter.replace(/…$/, '')}${texte ? ` : ${texte}` : ''}`} aria-describedby={decrit} className="etiquettes-ajout" items={restants.filter((o) => sansAccents(o.libelle).includes(sansAccents(frappe)))} inputValue={frappe} onInputChange={setFrappe} selectedKey={pris} menuTrigger="focus" allowsEmptyCollection
            onSelectionChange={(k) => { const o = restants.find((x) => x.id === k); if (!o) return; choixFait = true; setPris(o.id); setFrappe(''); changer([...valeurs, o.valeur]); }}>
            <SaisieDeListe placeholder={ajouter} />
            <Popover className="surface-flottante"><ListBox className="liste-choix" renderEmptyState={() => <p className="aide">Aucun choix ne correspond.</p>}>{lignesDeListe}</ListBox></Popover>
          </ComboBox>
        )}
      </div>
      {aide && <p id={`${id}-a`} className="aide">{aide}</p>}
      {erreur && <p id={`${id}-e`} className="champ-erreur" role="alert">{erreur}</p>}
    </div>
  );
}

/** Oui ou non, dans une fiche. */
export const Interrupteur = ({ label, labelCache, aide, erreur, lecture, valeur, changer }: Commun & { valeur: boolean; changer: (v: boolean) => void }) => (
  <div className="champ est-interrupteur">
    <Switch isSelected={valeur} onChange={changer} isDisabled={lecture} className="interrupteur"><span className="interrupteur-rail" aria-hidden="true" /><span className={labelCache ? 'sr' : undefined}>{label}</span></Switch>
    {aide && <p className="aide">{aide}</p>}
    {erreur && <p className="champ-erreur" role="alert">{erreur}</p>}
  </div>
);

/** Case à cocher, dans un formulaire ou une matrice (`labelCache`). */
export const Case = ({ label, labelCache, lecture, valeur, changer, partielle }: { label: ReactNode; labelCache?: boolean; lecture?: boolean; valeur: boolean; changer: (v: boolean) => void; partielle?: boolean }) => (
  <Checkbox className="case" isSelected={valeur} isIndeterminate={partielle} onChange={changer} isDisabled={lecture}>
    <span className="case-boite" aria-hidden="true">{partielle ? <Icone nom="moins" taille={12} /> : <Icone nom="coche" taille={12} />}</span><span className={labelCache ? 'sr' : undefined}>{label}</span>
  </Checkbox>
);

/** Choix exclusif dit en phrases (relier deux objets, sens d'une règle…). */
export function ChoixPhrases<T extends string>({ label, valeur, options, changer }: { label: string; valeur: T; options: { valeur: T; phrase: ReactNode; aide?: ReactNode; empeche?: string | null }[]; changer: (v: T) => void }) {
  const nom = useId();
  return (
    <fieldset className="phrases"><legend className="champ-label">{label}</legend>
      {options.map((o) => (
        <label key={o.valeur} className={o.empeche ? 'est-empeche' : undefined}><input type="radio" name={nom} checked={valeur === o.valeur} disabled={Boolean(o.empeche)} onChange={() => changer(o.valeur)} /><span>{o.phrase}{(o.empeche ?? o.aide) && <small>{o.empeche ?? o.aide}</small>}</span></label>
      ))}
    </fieldset>
  );
}
