// Colonnes d'un tableau réglées par la personne : visibles, ordre, largeur (maquette UX-RT, étape 4). Le réglage reste
// dans son navigateur, écran par écran ; il ne change ni le modèle, ni ce que le serveur rend, ni le fichier exporté.
import { useCallback, useMemo, useState, type CSSProperties, type ReactNode, type ThHTMLAttributes } from 'react';
import { Button, Checkbox } from 'antd';
import { DownOutlined, UpOutlined } from '@ant-design/icons';
import { affichage, COLONNES_DE_L_ECRAN, LARGEUR_DE_COLONNE, useAffichageDEcran, type ColonnesReglees, type VueGardee } from '../theme/affichage';
import { useEcran } from './contexte';
import { Separateur } from './Separateur';

interface ColonneReglable { chemin: string; libelle: string }

/**
 * Colonnes dans l'ordre choisi. La première de l'écran garde sa place : elle désigne la ligne et porte son lien.
 * Un chemin que l'écran n'a plus est ignoré ; une colonne ajoutée depuis prend sa place à la suite.
 */
export function ordonner<C extends ColonneReglable>(colonnes: C[], ordre: string[]): C[] {
  const rang = (c: C) => { const i = ordre.indexOf(c.chemin); return i < 0 ? ordre.length : i; };
  const [premiere, ...autres] = colonnes;
  return premiere ? [premiere, ...autres.sort((a, b) => rang(a) - rang(b))] : [];
}

export interface ReglageDesColonnes<C extends ColonneReglable = ColonneReglable> {
  visibles: C[];
  /** Toutes les colonnes que la personne peut masquer ou déplacer, dans l'ordre choisi. */
  reglables: C[];
  masquee(chemin: string): boolean;
  montrer(chemin: string, visible: boolean): void;
  deplacer(chemin: string, pas: 1 | -1): void;
  largeurDe(chemin: string): number | null;
  /** Pendant le geste, puis une fois fini ; null rend la colonne à sa largeur propre. */
  regler(chemin: string, largeur: number): void;
  finir(chemin: string, largeur: number | null): void;
  styleDe(chemin: string): CSSProperties | undefined;
  /** Null quand rien n'est réglé. */
  retablir: (() => void) | null;
}

export function useColonnesReglees<C extends ColonneReglable>(colonnes: C[], actif: boolean, vue: VueGardee | null = null): ReglageDesColonnes<C> {
  const { ref } = useEcran();
  // Une vue personnelle a ses propres colonnes ; les régler ne touche pas celles de l'écran.
  const deLEcran = useAffichageDEcran(ref).colonnes;
  const gardees = vue ? vue.colonnes : deLEcran;
  const reglees = actif && gardees ? gardees : COLONNES_DE_L_ECRAN;
  const [enReglage, setEnReglage] = useState<{ chemin: string; largeur: number } | null>(null);
  const garder = useCallback((c: ColonnesReglees | undefined) => (vue ? affichage.garderLaVue(ref, { ...vue, colonnes: c }) : affichage.changerLEcran(ref, { colonnes: c })), [ref, vue]);
  const changer = useCallback((changement: Partial<ColonnesReglees>) => garder({ ...reglees, ...changement }), [garder, reglees]);

  return useMemo(() => {
    const ordonnees = ordonner(colonnes, reglees.ordre);
    const reglables = actif ? ordonnees.slice(1) : [];
    const masquee = (chemin: string) => reglables.some((c) => c.chemin === chemin) && reglees.masquees.includes(chemin);
    const largeurDe = (chemin: string) => (enReglage?.chemin === chemin ? enReglage.largeur : reglees.largeurs[chemin] ?? null);
    return {
      visibles: ordonnees.filter((c) => !masquee(c.chemin)),
      reglables,
      masquee,
      montrer: (chemin, visible) => changer({ masquees: visible ? reglees.masquees.filter((c) => c !== chemin) : [...reglees.masquees, chemin] }),
      deplacer: (chemin, pas) => {
        const ordre = reglables.map((c) => c.chemin);
        const i = ordre.indexOf(chemin);
        const autre = ordre[i + pas];
        if (i < 0 || autre === undefined) return;
        ordre[i] = autre;
        ordre[i + pas] = chemin;
        changer({ ordre });
      },
      largeurDe,
      regler: (chemin, largeur) => setEnReglage({ chemin, largeur }),
      finir: (chemin, largeur) => {
        setEnReglage(null);
        const { [chemin]: _ancienne, ...autres } = reglees.largeurs;
        changer({ largeurs: largeur === null ? autres : { ...autres, [chemin]: largeur } });
      },
      styleDe: (chemin) => {
        const l = largeurDe(chemin);
        return l === null ? undefined : { width: l, minWidth: l, maxWidth: l, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
      },
      retablir: reglees.ordre.length || reglees.masquees.length || Object.keys(reglees.largeurs).length ? () => garder(undefined) : null,
    };
  }, [actif, changer, colonnes, enReglage, garder, reglees]);
}

/** Bord à tirer d'une colonne. Sans largeur choisie, le geste part de la largeur affichée. */
export function BordDeColonne({ col, reglage }: { col: ColonneReglable; reglage: ReglageDesColonnes }) {
  const choisie = reglage.largeurDe(col.chemin);
  const [affichee, setAffichee] = useState<number>(LARGEUR_DE_COLONNE.min);
  const mesurer = (bord: HTMLElement) => choisie ?? Math.round(bord.closest('th')?.getBoundingClientRect().width ?? LARGEUR_DE_COLONNE.min);
  return (
    <span className="df-bord-de-colonne" onFocus={(e) => setAffichee(mesurer(e.currentTarget))}>
      <Separateur
        nom={`Largeur de la colonne ${col.libelle}`}
        aGauche
        largeur={choisie ?? affichee}
        {...LARGEUR_DE_COLONNE}
        mesurer={mesurer}
        regler={(l) => reglage.regler(col.chemin, l)}
        finir={(l) => reglage.finir(col.chemin, l)}
        retablir={() => reglage.finir(col.chemin, null)}
      />
    </span>
  );
}

export interface ProprietesDEnTete extends ThHTMLAttributes<HTMLTableCellElement> { bord?: ReactNode }

/** Cellule d'en-tête : le bord vient après le contenu d'Ant Design, qui nomme la colonne d'après son seul titre. */
function CelluleDEnTete({ bord, children, ...reste }: ProprietesDEnTete) {
  return <th {...reste}>{children}{bord}</th>;
}
export const COMPOSANTS_DU_TABLEAU = { header: { cell: CelluleDEnTete } };

/** Section « Colonnes » du menu « Affichage ». */
export function ChoixDesColonnes({ reglage }: { reglage: ReglageDesColonnes }) {
  const { reglables } = reglage;
  return (
    <div className="df-colonnes-reglables" role="group" aria-label="Colonnes">
      <span className="df-discret">Colonnes</span>
      <ul>
        {reglables.map((c, i) => (
          <li key={c.chemin}>
            <Checkbox checked={!reglage.masquee(c.chemin)} onChange={(e) => reglage.montrer(c.chemin, e.target.checked)}>{c.libelle}</Checkbox>
            <Button type="text" size="small" icon={<UpOutlined aria-hidden />} aria-label={`Avancer ${c.libelle}`} disabled={i === 0} onClick={() => reglage.deplacer(c.chemin, -1)} />
            <Button type="text" size="small" icon={<DownOutlined aria-hidden />} aria-label={`Reculer ${c.libelle}`} disabled={i === reglables.length - 1} onClick={() => reglage.deplacer(c.chemin, 1)} />
          </li>
        ))}
      </ul>
      <p className="df-discret">Ces réglages sont les vôtres. Un fichier exporté garde toutes les colonnes.</p>
      {reglage.retablir ? <Button size="small" onClick={reglage.retablir}>Rétablir les colonnes</Button> : null}
    </div>
  );
}
