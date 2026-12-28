// L'atelier d'un écran (docs/studio.md, « L'atelier d'un écran » ; maquette UX-EC) : ce qu'on ajoute à gauche, l'écran
// au centre, ses réglages à droite. On glisse sur l'écran lui-même ; chaque geste est une saisie ordinaire, et le plan,
// en second onglet, en garde l'équivalent au clavier.
import { useEffect, useMemo, useRef, useState, type PointerEvent as Pointe, type ReactNode } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche, useSaisies } from '../../api/requetes';
import { defaire } from '../../api/saisies';
import type { Element, Fiche } from '../../api/types';
import { Alerte, Bouton, BoutonIcone, LienBouton, MenuActions, Segmente, Silhouette } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { Icone } from '../../atelier/Icone';
import { ContexteElement, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { useMenuReplie } from '../../cadre/Cadre';
import { aller } from '../../cadre/route';
import { SelonFiche } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { ajouter, champsDeLEcran, composantsDe, deplacerDUnCran, elementEcran, natureDe, noeudDeLaPiece, PIECES, poserContre, poserNoeud, surComposant, surLargeur, trouver, typeDe, type AvecChoix, type Largeur, type Piece } from '../../metier/ecrans';
import { copierBloc, peutSeCopier } from '../../metier/reglages-ecran';
import { noeudsDuRendu } from '../../metier/Rendu';
import { phraseMasques } from '../../../../../src/studio/interface.js';
import { ChoixPersonne } from './Personne';
import { ASavoir, EnTeteDeFiche, nature, usePersonne } from './Fiche';
import { adresseComparaison, choisi, choisir, fenetre, useApercu, useReglagesEcran } from './commun';
import { Fenetres } from './Fenetres';
import { Plan } from './Plan';
import { Reglages } from './Reglages';
import { Toile, type But, type Prise } from './Toile';

type Taille = 'ordinateur' | 'tablette' | 'telephone';
/** Barre de l'atelier et de la comparaison : où l'on est, et ce qui vaut pour tout l'écran. */
export function BarreEcran({ f, children, fin }: { f: Fiche; children?: ReactNode; fin?: ReactNode }) {
  return (
    <header className="atelier-barre">
      <LienBouton href="#/modele/ecrans" variante="nu" icone="retour">Écrans</LienBouton>
      <div className="atelier-titre"><h1 tabIndex={-1}>{f.label}</h1><p className="aide">{nature(f)} · {f.fonctionnaliteLabel ?? f.fonctionnalite}</p></div>
      {children}
      <div className="gestes">{fin}</div>
    </header>
  );
}

const CHAMP = /^(INPUT|TEXTAREA|SELECT)$/;

function Corps({ f }: { f: Fiche }) {
  const element = elementEcran(f);
  const fermee = useLecture();
  const [persona, poserPersonne] = usePersonne();
  const [dossier, setDossier] = useState<string | null>(null);
  const [taille, setTaille] = useState<Taille>('ordinateur');
  const [volet, setVolet] = useState<'ajouter' | 'plan'>('ajouter');
  const requete = useApercu(element, persona, dossier);
  const { data: reglages } = useReglagesEcran(element);
  const { data: pile } = useSaisies();
  const { occupe, saisir } = useSaisie(element);
  const c = useMagasin(choisi);
  const actuel = c?.ecran === `${f.module}:${f.nom}` ? trouver(f, c.pointeur) : null;
  const a = requete.data;
  const ecran = a?.ecrans?.[0];
  const html = ecran?.rendu ?? a?.sansDonnees?.rendu ?? null;
  const vus = useMemo(() => (html ? noeudsDuRendu(html) : null), [html]);
  const objets = reglages?.objets ?? [];
  const { libres, poses } = champsDeLEcran(f, objets);

  /** Une saisie de l'écran, puis le composant à choisir ensuite. */
  const envoyer = async (op: (x: Fiche) => AvecChoix) => {
    if (occupe || fermee) return;
    let vers: AvecChoix['choisir'];
    const r = await saisir((x) => { const o = op(x ?? f); vers = o.choisir; return o; });
    if (r && vers !== undefined) choisir(f, vers);
  };
  const sur = (geste: Parameters<typeof surComposant>[3]) => () => { if (actuel) void envoyer((x) => surComposant(x, actuel.pointeur, typeDe(actuel)!, geste)); };
  const gestes = {
    monter: sur({ geste: 'monter' }), descendre: sur({ geste: 'descendre' }), retirer: sur({ geste: 'retirer' }),
    largeur: (l: Largeur) => { if (actuel) void envoyer((x) => surLargeur(x, actuel.pointeur, typeDe(actuel)!, l)); },
    dupliquer: actuel && peutSeCopier(f, actuel, natureDe) ? () => void envoyer((x) => { const b = trouver(x, actuel.pointeur); return b ? copierBloc(x, b) : { erreur: 'ce bloc a changé de place' }; }) : null,
    renommer: (x: NonNullable<typeof actuel>, valeur: string | null) => void envoyer((y) => surComposant(y, x.pointeur, typeDe(x)!, { geste: 'libelle', valeur })),
  };

  // ---- Glisser : une pièce de la palette ou un composant de l'écran, suivi par la page entière --------------------
  const [tenue, setTenue] = useState<{ prise: Prise; x: number; y: number } | null>(null);
  const but = useRef<But | null>(null);
  const aGlisse = useRef(false);
  const lacher = useRef((_: Prise, __: But) => {});
  lacher.current = (prise, b) => {
    const source = 'pointeur' in prise ? prise.pointeur : { noeud: prise.noeud };
    const attendu = { source: typeof source === 'string' ? typeDe(trouver(f, source)) : null, cible: b.cible ? typeDe(trouver(f, b.cible)) : null };
    void envoyer((x) => poserContre(x, source, b.cible, b.cote, attendu));
  };
  const finir = useRef<(() => void) | null>(null);
  useEffect(() => () => finir.current?.(), []);
  const prendre = (prise: Prise, e: Pointe<HTMLElement>) => {
    if (fermee || occupe || e.button !== 0) return;
    const depart = { x: e.clientX, y: e.clientY };
    const scene = document.querySelector<HTMLElement>('.atelier-scene')!;
    let ici = depart;
    let glisse = false;
    let image = 0;
    // Près d'un bord de la scène, l'écran défile sous ce qu'on tient.
    const defiler = () => {
      const r = scene.getBoundingClientRect();
      const pas = ici.y < r.top + 48 ? -10 : ici.y > r.bottom - 48 ? 10 : 0;
      const dedans = ici.x > r.left && ici.x < r.right;
      if (pas && dedans) { const avant = scene.scrollTop; scene.scrollTop += pas; if (scene.scrollTop !== avant) setTenue((t) => t && { ...t }); }
      image = requestAnimationFrame(defiler);
    };
    const bouger = (ev: globalThis.PointerEvent) => {
      if (!glisse && Math.hypot(ev.clientX - depart.x, ev.clientY - depart.y) < 6) return;
      if (!glisse) { glisse = true; aGlisse.current = true; image = requestAnimationFrame(defiler); }
      ev.preventDefault();
      getSelection()?.removeAllRanges();
      ici = { x: ev.clientX, y: ev.clientY };
      setTenue({ prise, ...ici });
    };
    const fin = (garder: boolean) => {
      removeEventListener('pointermove', bouger); removeEventListener('pointerup', leve); removeEventListener('pointercancel', annule); removeEventListener('keydown', touche, true);
      cancelAnimationFrame(image);
      finir.current = null;
      const b = but.current;
      but.current = null;
      setTenue(null);
      if (glisse && garder && b) lacher.current(prise, b);
      setTimeout(() => { aGlisse.current = false; }, 0);
    };
    const leve = () => fin(true);
    const annule = () => fin(false);
    const touche = (ev: globalThis.KeyboardEvent) => { if (ev.key === 'Escape') { ev.stopPropagation(); fin(false); } };
    addEventListener('pointermove', bouger, { passive: false }); addEventListener('pointerup', leve); addEventListener('pointercancel', annule); addEventListener('keydown', touche, true);
    finir.current = annule;
  };

  const touches = useRef((_: KeyboardEvent) => {});
  touches.current = (e) => {
    const t = e.target as HTMLElement;
    if (CHAMP.test(t.tagName) || t.isContentEditable || document.querySelector('.voile') || !actuel) return;
    const surLEcran = t === document.body || t.closest('.atelier-scene') || t.closest('.plan') || t.id === 'contenu';
    if (e.key === 'Escape' && surLEcran) { choisir(f, null); return; }
    if (fermee || !surLEcran) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); gestes.retirer(); return; }
    // Dans le plan, Alt et les flèches sont déjà les siennes.
    if (e.altKey && !t.closest('.plan') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const g = e.key === 'ArrowUp' ? 'monter' : 'descendre'; if (deplacerDUnCran(composantsDe(f), actuel.pointeur, g)) gestes[g](); }
  };
  useEffect(() => { const h = (e: KeyboardEvent) => touches.current(e); addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, []);

  const piece = (cle: string, libelle: ReactNode, nom: string, icone: Parameters<typeof Icone>[0]['nom'], noeud: () => Record<string, unknown> | string, poser: (x: Fiche) => AvecChoix) => (
    <button key={cle} type="button" className="piece" disabled={Boolean(fermee)} aria-disabled={occupe || undefined}
      onPointerDown={(e) => { const n = e.pointerType === 'mouse' ? noeud() : ''; if (typeof n !== 'string') prendre({ noeud: n, nom }, e); }} onClick={() => { if (!aGlisse.current) void envoyer(poser); }}>
      <Icone nom={icone} taille={14} /><span>{libelle}</span>
    </button>
  );
  const enBloc = (p: Piece) => (x: Fiche): AvecChoix => { const n = noeudDeLaPiece(x, p, objets); return typeof n === 'string' ? { erreur: n } : poserNoeud(x, n, actuel?.pointeur ?? null); };
  const absent = a?.nonMontres?.[0];
  const personne = a?.personas?.find((p) => p.id === a.persona);
  return (
    <div className="atelier" data-tient={tenue ? '' : undefined}>
      <BarreEcran f={f} fin={<>
        <LienBouton href={adresseComparaison(element, a?.persona)}>Comparer</LienBouton>
        <BoutonIcone nom="Annuler la dernière saisie" icone="annuler" isDisabled={!pile?.annuler || occupe || Boolean(fermee)} onPress={() => void defaire('annuler')} />
        <span className="est-retourne"><BoutonIcone nom="Refaire" icone="annuler" isDisabled={!pile?.refaire || occupe || Boolean(fermee)} onPress={() => void defaire('refaire')} /></span>
        <MenuActions sujet={f.label!} actions={[{ libelle: 'Parcours, droits et utilisations', icone: 'ouvrir', href: adresseDe(element)! }, { libelle: 'Voir le parcours', icone: 'schema', href: `#/modele/ecrans/${f.module}?vue=schema` }, { libelle: 'Dupliquer l\'écran…', icone: 'copier', faire: () => fenetre.poser({ sorte: 'dupliquer', ecran: element }) }]} />
      </>}>
        <Segmente label="Largeur montrée" valeur={taille} changer={setTaille} options={[{ valeur: 'ordinateur', libelle: 'Ordinateur' }, { valeur: 'tablette', libelle: 'Tablette' }, { valeur: 'telephone', libelle: 'Téléphone' }]} />
        {a?.personas && a.personas.length > 0 && <div className="atelier-choix"><ChoixPersonne sansTitre personnes={a.personas} valeur={a.persona} changer={poserPersonne} /></div>}
        {ecran?.dossiers && ecran.dossiers.length > 1 && <div className="atelier-choix"><ChampChoix label="Dossier montré" labelCache valeur={ecran.fichier ?? null} options={ecran.dossiers.map((d) => ({ valeur: d.page, libelle: d.label }))} changer={setDossier} /></div>}
      </BarreEcran>
      <aside className="atelier-gauche" aria-label="Ajouter et plan">
        <Segmente label="À gauche" valeur={volet} changer={setVolet} options={[{ valeur: 'ajouter', libelle: 'Ajouter' }, { valeur: 'plan', libelle: 'Plan' }]} />
        {volet === 'plan' ? <Plan f={f} actuel={actuel} vus={vus} /> : <>
          {f.chemins && f.chemins.length > 0 && <section aria-labelledby="titre-champs"><h2 id="titre-champs">Champs à placer</h2>
            {libres.length ? <div className="pieces">{libres.map((x) => piece(x.chemin, <>{x.label}{x.requis && <small> obligatoire</small>}</>, x.label, 'crayon', () => ({ field: { bind: x.chemin } }), (y) => ajouter(y, actuel?.pointeur ?? null, { sorte: 'champ', chemins: [x.chemin], libelle: '', titre: '', rang: 0, objet: null })))}</div> : <p className="aide">Tous les champs sont sur l'écran.</p>}
            {poses.length > 0 && <details><summary>Déjà sur l'écran ({poses.length})</summary><ul>{poses.map((x) => <li key={x.chemin}><button type="button" onClick={() => choisir(f, x.pointeur)}>{x.label}</button></li>)}</ul></details>}
          </section>}
          <section aria-labelledby="titre-blocs"><h2 id="titre-blocs">Blocs</h2>
            <div className="pieces est-deux">{PIECES.map((p) => piece(p.valeur, p.libelle, p.libelle, p.icone, () => noeudDeLaPiece(f, p.valeur, objets), enBloc(p.valeur)))}
              {!fermee && <button type="button" className="piece est-autre" onClick={() => fenetre.poser({ sorte: 'ajout', ecran: element })}><Icone nom="plus" taille={14} /><span>Autre chose…</span></button>}</div>
          </section>
          <p className="aide">{fermee ? `En lecture : ${fermee}` : 'Glissez sur l\'écran, ou cliquez pour ajouter après ce qui est choisi.'}</p>
        </>}
      </aside>
      <section className="atelier-scene" tabIndex={0} aria-label="L'écran" onClick={(e) => { if (e.target === e.currentTarget) choisir(f, null); }}>
        {requete.error && !a ? <Alerte ton="erreur" titre="L'écran ne peut pas être montré"><p>{(requete.error as Error).message}</p></Alerte>
          : a?.indisponible ? <Alerte ton="attention" titre="Pas d'aperçu avec le jeu d'essai"><p>{a.indisponible}. Montré sans données.</p></Alerte>
            : a && !ecran && personne ? <Alerte titre={absent ? `${personne.label} a accès à cet écran, sans dossier à lui montrer` : `${personne.label} n'a pas accès à cet écran`}><p>Montré sans données. Choisissez une autre personne pour le voir rempli.</p></Alerte> : null}
        {html === null ? <Silhouette annonce="L'écran se prépare avec le jeu d'essai…" />
          : <Toile f={f} titre={f.label!} html={html} largeur={taille} choisi={actuel} choisir={(p) => choisir(f, p)} lecture={Boolean(fermee)} occupe={occupe} tenue={tenue} prendre={prendre} visee={(b) => { but.current = b; }} aGlisse={aGlisse} gestes={gestes} />}
        {ecran && <p className="aide">{[ecran.sansEnregistrement ? `Le jeu d'essai n'a aucune ligne pour ${personne?.label ?? 'cette personne'}` : '', phraseMasques(ecran.masques)].filter(Boolean).map((t) => `${t}. `)}</p>}
      </section>
      <aside className="atelier-droite" aria-label="Réglages">
        <ASavoir f={f} />
        {actuel ? <Reglages key={actuel.pointeur} f={f} c={actuel} vus={vus} /> : (
          <section className="reglages" aria-labelledby="titre-lecran">
            <h2 id="titre-lecran">L'écran</h2>
            <Propriete label="Titre" valeur={f.titreEcrit ?? f.label} requis op={(title) => ({ op: 'modifierEcran', module: f.module, ecran: f.nom, changements: { title } })} />
            <Propriete label="À quoi il sert" type="zone" vide="À dire" valeur={f.description} op={(description) => ({ op: 'modifierEcran', module: f.module, ecran: f.nom, changements: { description } })} />
            <EnTeteDeFiche f={f} />
            <p className="aide">Cliquez un élément pour le régler, double-cliquez un texte pour le changer sur place. Suppr le retire, Alt + ↑ ↓ le déplace.</p>
            <Bouton onPress={() => aller(adresseDe(element)!)}>Parcours, droits et utilisations</Bouton>
          </section>
        )}
      </aside>
      {tenue && <div className="atelier-fantome" style={{ left: tenue.x + 12, top: tenue.y + 10 }} aria-hidden="true">{tenue.prise.nom}</div>}
      <Fenetres />
    </div>
  );
}

export default function Atelier({ element }: { element: Element }) {
  const requete = useFiche(element);
  useMenuReplie();
  return <ContexteElement.Provider value={element}><SelonFiche requete={requete} retour="#/modele/ecrans">{(f) => <Corps f={f} />}</SelonFiche></ContexteElement.Provider>;
}
