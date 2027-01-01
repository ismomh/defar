// Les quatre gabarits du studio (docs/refonte-studio-defar.md, sections 4.1 et 4.2) : liste et fiche, page, décision,
// schéma. Un écran compose l'un d'eux ; il n'en invente pas un cinquième.
import { EtMaintenant } from '../metier/Suites';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { adresseDe } from '../../../../src/studio/adresses.js';
import { BoutonIcone, LigneAjouter, LienBouton, MenuActions, sansAccents, Silhouette, Vide, type Action } from '../atelier/base';
import { ContexteElement, useLecture } from '../atelier/saisie';
import { Icone } from '../atelier/Icone';
import { ErreurApi } from '../api/client';
import type { Element } from '../api/types';
import { viderLaPile } from '../cadre/route';

// ---- Liste et fiche ----------------------------------------------------------------------------------------------

export interface LigneListe { element: Element; titre: string; detail?: string; marque?: ReactNode; /** Profondeur dans un arbre. */ retrait?: number }
export interface GroupeListe { cle: string; titre: string; lignes: LigneListe[]; lien?: string }

/**
 * Colonne de gauche : les éléments, groupés par module. Au-delà de quelques lignes, on filtre en tapant ; un groupe
 * replié s'ouvre s'il contient l'élément ouvert ou un résultat.
 */
export function ListeEtFiche({ titre, groupes, actif, ajouter, vide, children, tete, resume }: { titre: string; groupes: GroupeListe[]; actif: Element | null; ajouter?: { libelle: string; faire: () => void; /** Autres façons de créer la même chose. */ autres?: Action[] }; vide: ReactNode; children: ReactNode; tete?: ReactNode; /** Sans choix, la zone de droite porte un bilan : le téléphone le montre avant la liste. */ resume?: boolean }) {
  const [filtre, setFiltre] = useState('');
  const [ouverts, setOuverts] = useState<Record<string, boolean>>({});
  const fermee = useLecture();
  const cleActive = actif ? adresseDe(actif) : null;
  const total = groupes.reduce((n, g) => n + g.lignes.length, 0);
  const f = sansAccents(filtre);
  const vus = groupes.map((g) => ({ ...g, lignes: f ? g.lignes.filter((l) => sansAccents(`${l.titre} ${l.detail ?? ''}`).includes(f)) : g.lignes })).filter((g) => !f || g.lignes.length);
  // Sans choix de la personne, seul le groupe de l'élément ouvert l'est dans un grand projet ; tous le sont dans un petit.
  const contient = (g: GroupeListe) => g.lignes.some((l) => adresseDe(l.element) === cleActive) || g.lien === cleActive;
  const estOuvert = (g: GroupeListe) => Boolean(f) || (ouverts[g.cle] ?? (total <= 40 || contient(g)));
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [cleActive]);
  return (
    <div className={`liste-fiche${actif ? ' a-une-fiche' : resume ? ' a-un-resume' : ''}`}>
      <section className="liste" aria-labelledby="titre-liste">
        <div className="liste-tete"><h1 id="titre-liste">{titre}</h1>{ajouter && !fermee && <BoutonIcone nom={ajouter.libelle} icone="plus" onPress={ajouter.faire} />}{ajouter?.autres && !fermee && <MenuActions compact sujet={titre} actions={ajouter.autres} />}</div>
        {tete}
        {total > 8 && <input type="search" className="champ-controle liste-filtre" aria-label={`Filtrer : ${titre}`} placeholder={`Filtrer ${total} éléments`} value={filtre} onChange={(e) => setFiltre(e.target.value)} autoComplete="off" />}
        <nav aria-label={titre} ref={nav}>
          {total === 0 && !f ? vide : vus.map((g) => {
            const o = estOuvert(g);
            const lignes = <ul>{g.lignes.map((l) => { const a = adresseDe(l.element)!; return <li key={a}><a href={a} aria-current={a === cleActive ? 'page' : undefined} style={l.retrait ? { paddingLeft: `${12 + Math.min(l.retrait, 6) * 14}px` } : undefined}><span>{l.titre}{l.detail && <small>{l.detail}</small>}</span>{l.marque}</a></li>; })}</ul>;
            if (groupes.length === 1 && !g.lien) return <div key={g.cle}>{lignes}</div>;
            return (
              <section key={g.cle}>
                <h2><button type="button" aria-expanded={o} onClick={() => setOuverts((x) => ({ ...x, [g.cle]: !o }))}><Icone nom={o ? 'bas' : 'droite'} taille={12} />{g.titre}<span className="liste-compte">{g.lignes.length}</span></button>{g.lien && <a href={g.lien} aria-current={g.lien === cleActive ? 'page' : undefined} aria-label={`Ouvrir ${g.titre}`}><Icone nom="ouvrir" taille={14} /></a>}</h2>
                {o && lignes}
              </section>
            );
          })}
          {f && !vus.length && <p className="aide" role="status">Rien ne correspond à « {filtre} ».</p>}
          {ajouter && !fermee && !f && <LigneAjouter faire={ajouter.faire}>{ajouter.libelle}…</LigneAjouter>}
        </nav>
      </section>
      <div className="fiche-zone">{children}</div>
    </div>
  );
}

/** Lecture d'une fiche : silhouette, introuvable, ou son contenu. */
export function SelonFiche<T>({ requete, children, retour, frais = false }: { requete: { data?: T; error: unknown; isPending: boolean; isFetching?: boolean; refetch?: () => unknown }; children: (donnees: T) => ReactNode; retour?: string; /** Une fenêtre part de la fiche à jour : sa saisie se prépare en s'ouvrant, elle attend donc la relecture en cours. */ frais?: boolean }) {
  const { data, error } = requete;
  const [prete, setPrete] = useState(!frais);
  const aJour = prete || !requete.isFetching;
  useEffect(() => { if (aJour && data !== undefined) setPrete(true); }, [aJour, data]);
  if (data !== undefined && aJour && !(error instanceof ErreurApi && error.status === 404)) return <>{children(data)}</>;
  if (error) {
    const absent = error instanceof ErreurApi && error.status === 404;
    return (
      <Vide titre={absent ? 'Cet élément n\'existe pas, ou n\'existe plus' : 'La lecture n\'a pas abouti'} action={retour ? <LienBouton href={retour}>Revenir à la liste</LienBouton> : undefined}>
        <p>{absent ? 'Il a peut-être été renommé ou supprimé depuis que vous avez ce lien. Cherchez-le par son libellé avec la touche « / ».' : `${(error as Error).message}. Rien n'a été modifié ; rechargez la page pour réessayer.`}</p>
      </Vide>
    );
  }
  return <Silhouette annonce="Lecture de la fiche…" />;
}

// ---- Fiche -------------------------------------------------------------------------------------------------------

const Sommaire = createContext<((id: string, titre: string) => () => void) | null>(null);

interface PropsFiche { element: Element; sorte: string; titre: ReactNode; phrase?: ReactNode; etat?: ReactNode; principale?: ReactNode; actions?: (Action | null | false | undefined)[]; nom: string; children: ReactNode; liste?: { href: string; libelle: string }; /** Toute la largeur : un écran et son plan côte à côte. */ large?: boolean }
/** Fiche d'un élément : en-tête, puis ses parties dans l'ordre fixé (section 4.2), avec un sommaire collé. */
export function Fiche({ element, sorte, titre, phrase, etat, principale, actions, nom, children, liste, large }: PropsFiche) {
  const [parties, setParties] = useState<{ id: string; titre: string }[]>([]);
  const [vue, setVue] = useState<string | null>(null);
  const zone = useRef<HTMLElement>(null);
  const fermee = useLecture();
  const cle = adresseDe(element);
  const inscrire = useMemo(() => (id: string, t: string) => {
    setParties((p) => {
      const sans = p.filter((x) => x.id !== id);
      const ordre = [...document.querySelectorAll('.fiche .partie')].map((e) => e.id);
      return [...sans, { id, titre: t }].sort((a, b) => ordre.indexOf(a.id) - ordre.indexOf(b.id));
    });
    return () => setParties((p) => p.filter((x) => x.id !== id));
  }, []);
  useEffect(() => { viderLaPile(); }, [cle]);
  useEffect(() => {
    const o = new IntersectionObserver((l) => { const v = l.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setVue(v.target.id); }, { rootMargin: '-120px 0px -60% 0px' });
    for (const p of parties) { const e = document.getElementById(p.id); if (e) o.observe(e); }
    return () => o.disconnect();
  }, [parties]);
  return (
    <ContexteElement.Provider value={element}>
      <article className={`fiche${large ? ' est-large' : ''}`} ref={zone} aria-labelledby="titre-fiche">
        <header className="fiche-tete">
          {liste && <a className="fiche-retour" href={liste.href}><Icone nom="retour" taille={14} />{liste.libelle}</a>}
          <div className="fiche-titre"><div><p className="aide">{sorte}{etat && <> {etat}</>}</p><h2 id="titre-fiche" tabIndex={-1} data-titre-fiche={nom}>{titre}</h2></div><div className="gestes">{principale}{actions && <MenuActions sujet={nom} actions={actions} />}</div></div>
          {phrase && <div className="fiche-phrase">{phrase}</div>}
          {fermee && <p className="fiche-lecture"><Icone nom="verrou" taille={14} />En lecture : {fermee}</p>}
        </header>
        {parties.length > 1 && <nav className="sommaire" aria-label="Dans cette fiche">{parties.map((p) => <button key={p.id} type="button" aria-current={vue === p.id ? 'true' : undefined} onClick={() => { const e = document.getElementById(p.id); e?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); e?.querySelector('h3')?.focus({ preventScroll: true }); }}>{p.titre}</button>)}</nav>}
        <EtMaintenant element={element} />
        <Sommaire.Provider value={inscrire}>{children}</Sommaire.Provider>
      </article>
    </ContexteElement.Provider>
  );
}

/** Partie d'une fiche. Vide, elle tient en une ligne, avec « Ajouter ». */
export function Partie({ id, titre, compte, ajouter, vide, estVide, outils, children }: { id: string; titre: string; compte?: number; ajouter?: { libelle: string; faire: () => void }; vide?: ReactNode; estVide?: boolean; outils?: ReactNode; children?: ReactNode }) {
  const inscrire = useContext(Sommaire);
  const fermee = useLecture();
  const cle = `partie-${id}`;
  useEffect(() => inscrire?.(cle, titre), [inscrire, cle, titre]);
  return (
    <section className={`partie${estVide ? ' est-vide' : ''}`} id={cle} aria-labelledby={`${cle}-t`}>
      <div className="partie-tete"><h3 id={`${cle}-t`} tabIndex={-1}>{titre}{compte !== undefined && compte > 0 && <span className="partie-compte">{compte}</span>}</h3>{estVide && <p className="partie-vide">{vide}</p>}<div className="gestes">{outils}{ajouter && !fermee && <BoutonIcone nom={ajouter.libelle} icone="plus" onPress={ajouter.faire} />}</div></div>
      {children}
    </section>
  );
}

// ---- Page --------------------------------------------------------------------------------------------------------

/** Une colonne lisible. */
export const Page = ({ titre, phrase, principale, actions, large, children }: { titre: string; phrase?: ReactNode; principale?: ReactNode; actions?: (Action | null | false | undefined)[]; large?: boolean; children: ReactNode }) => (
  <div className={`page${large ? ' est-large' : ''}`}>
    <header className="page-tete"><div><h1 tabIndex={-1}>{titre}</h1>{phrase && <p className="page-phrase">{phrase}</p>}</div><div className="gestes">{principale}{actions && <MenuActions sujet={titre} actions={actions} />}</div></header>
    {children}
  </div>
);

// ---- Décision ----------------------------------------------------------------------------------------------------

/** Ce qui change à gauche, l'effet à droite, et la décision toujours à l'écran, en bas. */
export const Decision = ({ titre, phrase, etat, actions, changements, effet, titreEffet = 'L\'effet', decision, compte }: { titre: string; phrase?: ReactNode; etat?: ReactNode; actions?: (Action | null | false | undefined)[]; changements: ReactNode; effet: ReactNode; titreEffet?: string; decision: ReactNode; compte?: ReactNode }) => (
  <div className="decision">
    <header className="page-tete"><div><p className="aide">{etat}</p><h1 tabIndex={-1}>{titre}</h1>{phrase && <div className="page-phrase">{phrase}</div>}</div><div className="gestes">{actions && <MenuActions sujet={titre} actions={actions} />}</div></header>
    <div className="decision-corps"><section className="decision-changements" aria-label="Ce qui change">{changements}</section><section className="decision-effet" aria-label={titreEffet}>{effet}</section></div>
    <div className="decision-barre" role="region" aria-label="Décider"><div className="decision-compte" role="status">{compte}</div><div className="gestes">{decision}</div></div>
  </div>
);

// ---- Schéma ------------------------------------------------------------------------------------------------------

/** Canevas en grand ; le panneau de détail du cadre s'ouvre à sa droite. */
export const PageSchema = ({ titre, phrase, outils, children }: { titre: string; phrase?: ReactNode; outils?: ReactNode; children: ReactNode }) => (
  <div className="page-schema"><header className="page-tete"><div><h1 tabIndex={-1}>{titre}</h1>{phrase && <p className="page-phrase">{phrase}</p>}</div><div className="gestes">{outils}</div></header>{children}</div>
);

