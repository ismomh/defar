// Petits composants du système « Atelier » : boutons, liens, marques, messages, sections repliables. Tout ce qui
// demande un comportement au clavier (menus, listes, dialogues) s'appuie sur React Aria Components.
import { useId, type ReactNode } from 'react';
import { Button, Link, Menu, MenuItem, MenuTrigger, Popover, Tooltip, TooltipTrigger, ToggleButton, ToggleButtonGroup, type ButtonProps } from 'react-aria-components';
import { Icone, type NomIcone } from './Icone';

type Variante = 'principal' | 'accent' | 'simple' | 'nu' | 'danger';
interface PropsBouton extends Omit<ButtonProps, 'children' | 'className' | 'style'> {
  children: ReactNode;
  variante?: Variante;
  icone?: NomIcone;
  petit?: boolean;
  /** Raison pour laquelle le geste n'est pas offert : le bouton reste atteignable et la dit. */
  empeche?: string | null;
}

/** Bouton du studio. « principal » : une seule fois par écran. */
export function Bouton({ children, variante = 'simple', icone, petit, empeche, onPress, ...reste }: PropsBouton) {
  const b = (
    <Button {...reste} onPress={empeche ? undefined : onPress} aria-disabled={empeche ? true : undefined} className={`bouton est-${variante}${petit ? ' est-petit' : ''}`}>
      {icone && <Icone nom={icone} taille={petit ? 14 : 16} />}
      <span>{children}</span>
    </Button>
  );
  return empeche ? <Bulle texte={empeche}>{b}</Bulle> : b;
}

/** Bouton réduit à son icône : son nom est lu et montré au survol et au focus. */
export function BoutonIcone({ nom, icone, petit, ...reste }: { nom: string; icone: NomIcone; petit?: boolean } & Omit<ButtonProps, 'children' | 'className' | 'style'>) {
  return <Bulle texte={nom}><Button {...reste} aria-label={nom} className={`bouton-icone${petit ? ' est-petit' : ''}`}><Icone nom={icone} taille={petit ? 14 : 18} /></Button></Bulle>;
}

export function Bulle({ texte, cote, children }: { texte: string; /** À droite plutôt qu'au-dessus : une colonne d'icônes. */ cote?: boolean; children: ReactNode }) {
  return <TooltipTrigger delay={cote ? 150 : 500} closeDelay={80}>{children}<Tooltip className="bulle" offset={6} placement={cote ? 'right' : 'top'}>{texte}</Tooltip></TooltipTrigger>;
}

/** Lien qui a l'allure d'un bouton : il mène ailleurs, il n'agit pas. */
export const LienBouton = ({ href, children, variante = 'simple', icone, petit }: { petit?: boolean; href: string; children: ReactNode; variante?: Variante; icone?: NomIcone }) => (
  <Link href={href} className={`bouton est-${variante}${petit ? ' est-petit' : ''}`}>{icone && <Icone nom={icone} taille={16} />}<span>{children}</span></Link>
);

export interface Action { libelle: string; icone?: NomIcone; danger?: boolean; faire?: () => void; href?: string; empeche?: string | null; /** Touche qui fait la même chose, montrée au bout de la ligne. */ touche?: string }
type Actions = (Action | null | false | undefined)[];
/** Les lignes d'un menu de gestes, dans un bouton « Actions » ou au clic droit. */
export function LignesDActions({ sujet, actions, fermer }: { sujet: string; actions: Actions; fermer?: () => void }) {
  const liste = actions.filter(Boolean) as Action[];
  return (
    <Menu className="menu-actions" aria-label={`Actions sur « ${sujet} »`} disabledKeys={liste.filter((a) => a.empeche).map((a) => a.libelle)} onClose={fermer} autoFocus={fermer ? 'first' : undefined}>
      {liste.map((a) => (
        <MenuItem key={a.libelle} id={a.libelle} textValue={a.libelle} href={a.href} onAction={a.faire} className={`menu-actions-geste${a.danger ? ' est-danger' : ''}`}>
          {a.icone && <Icone nom={a.icone} taille={16} />}<span>{a.libelle}{a.empeche && <small>{a.empeche}</small>}</span>{a.touche && <kbd aria-hidden="true">{a.touche}</kbd>}
        </MenuItem>
      ))}
    </Menu>
  );
}
/** Menu « Actions » d'une fiche, d'une ligne ou d'un panneau : le même partout, nommé d'après son sujet. */
export function MenuActions({ sujet, actions, compact }: { sujet: string; actions: Actions; compact?: boolean }) {
  const liste = actions.filter(Boolean) as Action[];
  if (!liste.length) return null;
  return (
    <MenuTrigger>
      <Button className={compact ? 'bouton-icone' : 'bouton est-simple'} aria-label={`Actions sur « ${sujet} »`}><Icone nom="actions" taille={compact ? 18 : 16} />{!compact && <span>Actions</span>}</Button>
      <Popover className="surface-flottante" placement="bottom end">
        <LignesDActions sujet={sujet} actions={liste} />
      </Popover>
    </MenuTrigger>
  );
}

/** Choix exclusif de deux ou trois vues d'une même chose (« Schéma | Liste »). */
export function Segmente<T extends string>({ label, valeur, options, changer }: { label: string; valeur: T; options: { valeur: T; libelle: string; icone?: NomIcone }[]; changer: (v: T) => void }) {
  return (
    <ToggleButtonGroup className="segmente" aria-label={label} selectionMode="single" disallowEmptySelection selectedKeys={[valeur]} onSelectionChange={(s) => { const v = [...s][0] as T; if (v) changer(v); }}>
      {options.map((o) => <ToggleButton key={o.valeur} id={o.valeur}>{o.icone && <Icone nom={o.icone} taille={14} />}{o.libelle}</ToggleButton>)}
    </ToggleButtonGroup>
  );
}

type Ton = 'neutre' | 'accent' | 'ajoute' | 'modifie' | 'retire' | 'hypothese';
/** Marque courte : un mot, jamais une couleur seule. */
export const Marque = ({ ton = 'neutre', children }: { ton?: Ton; children: ReactNode }) => <span className={`marque est-${ton}`}>{children}</span>;

type TonMessage = 'info' | 'succes' | 'attention' | 'erreur';
/** Message dans la page : ce qui se passe, puis comment continuer. */
export function Alerte({ ton = 'info', titre, children, actions, fermer }: { ton?: TonMessage; titre: string; children?: ReactNode; actions?: ReactNode; fermer?: () => void }) {
  return (
    <section className={`alerte est-${ton}`} role={ton === 'erreur' ? 'alert' : 'status'}>
      <Icone nom={ton === 'succes' ? 'coche' : ton === 'info' ? 'info' : 'anomalies'} />
      <div className="alerte-texte"><p className="alerte-titre">{titre}</p>{children && <div>{children}</div>}{actions && <div className="gestes">{actions}</div>}</div>
      {fermer && <BoutonIcone nom="Fermer ce message" icone="fermer" petit onPress={fermer} />}
    </section>
  );
}

/** État vide : à quoi sert la page, un exemple, un bouton. */
export const Vide = ({ titre, children, action }: { titre: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="vide"><p className="vide-titre">{titre}</p>{children && <div className="vide-texte">{children}</div>}{action && <div className="gestes">{action}</div>}</div>
);

/** Contenu en cours de lecture : la forme de ce qui vient, et l'annonce pour un lecteur d'écran. */
export const Silhouette = ({ annonce = 'Lecture en cours…', lignes = 5 }: { annonce?: string; lignes?: number }) => (
  <div className="silhouette"><span className="sr" role="status">{annonce}</span>{Array.from({ length: lignes }, (_, i) => <span key={i} aria-hidden="true" />)}</div>
);

/**
 * Réglages rares (section 4.6) : repliés, avec ce qui n'a pas sa valeur par défaut dit sur la ligne.
 * `modifies` : les réglages qui s'écartent du défaut, en mots.
 */
export function Replie({ titre, modifies = [], resume, children, ouvert, niveau = 3 }: { titre: string; modifies?: string[]; resume?: string; children: ReactNode; ouvert?: boolean; niveau?: 2 | 3 | 4 }) {
  const H = `h${niveau}` as 'h3';
  const dit = resume ?? (modifies.length ? `${modifies.length} ${modifies.length > 1 ? 'modifiés' : 'modifié'} : ${modifies.join(', ')}` : null);
  return (
    <details className="replie" open={ouvert}>
      <summary><Icone nom="droite" taille={14} /><H>{titre}</H>{dit && <span className="replie-resume">{dit}</span>}</summary>
      <div className="replie-contenu">{children}</div>
    </details>
  );
}

/** Une ligne « libellé, valeur » d'une fiche lue ou modifiée. */
export function Ligne({ label, aide, children, pour }: { label: ReactNode; aide?: ReactNode; children: ReactNode; pour?: string }) {
  const id = useId();
  return (
    <div className="ligne" role="group" aria-labelledby={id}>
      {pour ? <label id={id} htmlFor={pour} className="ligne-label">{label}</label> : <span id={id} className="ligne-label">{label}</span>}
      <div className="ligne-valeur">{children}{aide && <p className="aide">{aide}</p>}</div>
    </div>
  );
}

export interface Colonne<T> { cle: string; titre: string; cellule: (x: T) => ReactNode; large?: boolean; cachee?: boolean }
/**
 * Tableau simple. `ouvrir` : ouvre la ligne dans le panneau ; le bouton de la première cellule porte le geste, la
 * ligne entière le rend plus facile à viser.
 */
export function Tableau<T>({ legende, colonnes, lignes, cle, ouvrir, actif, origine, pied }: { legende: string; colonnes: Colonne<T>[]; lignes: T[]; cle: (x: T) => string; ouvrir?: (x: T) => void; actif?: string | null; origine?: string; pied?: ReactNode }) {
  return (
    <div className="tableau-cadre" tabIndex={-1}>
      <table className="tableau">
        <caption className="sr">{legende}</caption>
        <thead><tr>{colonnes.map((c) => <th key={c.cle} scope="col" className={c.large ? 'est-large' : undefined}>{c.cachee ? <span className="sr">{c.titre}</span> : c.titre}</th>)}</tr></thead>
        <tbody>
          {lignes.map((x) => {
            const k = cle(x);
            return (
              <tr key={k} className={ouvrir ? 'est-ouvrable' : undefined} aria-current={actif === k ? 'true' : undefined} onClick={ouvrir ? (e) => { if (!(e.target as HTMLElement).closest('a, button, input, select, textarea, [role="button"]')) ouvrir(x); } : undefined}>
                {colonnes.map((c, i) => (i === 0
                  ? <th key={c.cle} scope="row" data-titre={c.titre}>{ouvrir ? <button type="button" className="lien-discret" data-origine={origine ? `${origine}:${k}` : undefined} onClick={() => ouvrir(x)}>{c.cellule(x)}</button> : c.cellule(x)}</th>
                  : <td key={c.cle} data-titre={c.titre}>{c.cellule(x)}</td>))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {pied}
    </div>
  );
}

/** Ligne « Ajouter… » à la fin d'une liste : avec le « + » de sa tête, les deux seuls endroits où l'on ajoute. */
export const LigneAjouter = ({ children, faire }: { children: ReactNode; faire: () => void }) => <Button className="ligne-ajouter" onPress={faire}><Icone nom="plus" taille={14} />{children}</Button>;

export const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
export const date = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const heure = (iso: string) => { const d = new Date(iso); return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`; };
export const sansAccents = (t: unknown) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
