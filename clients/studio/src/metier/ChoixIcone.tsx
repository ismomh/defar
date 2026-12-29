// Choisir une icône (docs/icones.md, maquette UX-IC) : le champ ou la prise qui la montre, et sa fenêtre.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button, Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { COURANTES } from '../../../../src/icones/recherche.js';
import { saisir, type AFaire } from '../api/saisies';
import type { Element } from '../api/types';
import { Bouton, BoutonIcone, Bulle, sansAccents, Segmente } from '../atelier/base';
import { Icone } from '../atelier/Icone';
import { useLecture } from '../atelier/saisie';
import { DessinDIcone, EnPlace, useIcones, type Icones } from './icones';
import { ImportIcone } from './ImportIcone';

const nombre = (n: number) => n.toLocaleString('fr-FR');
/** Icônes montrées d'un coup ; la suite vient en défilant. */
const TRANCHE = 240;
interface Bloc { titre: string; noms: string[] }

interface PropsFenetre {
  /** Ce qui portera l'icône (« Pilotage », « Nouvelle demande »). */
  sujet: string;
  usage: 'menu' | 'bouton';
  valeur: string | null;
  choisir: (nom: string | null) => void;
  fermer: () => void;
}
export function FenetreIcone({ sujet, usage, valeur, choisir, fermer }: PropsFenetre) {
  const icones = useIcones();
  const [vue, setVue] = useState<'choix' | 'import'>('choix');
  return (
    <ModalOverlay isOpen onOpenChange={(v) => { if (!v) fermer(); }} className="voile est-icone">
      <Modal className="fenetre fenetre-icone"><Dialog className="fenetre-icone-contenu">
        {vue === 'import'
          ? <ImportIcone sujet={sujet} retour={() => setVue('choix')} fermer={fermer} fini={choisir} />
          : <Choix {...{ icones, sujet, usage, valeur, choisir, fermer }} importer={() => setVue('import')} />}
      </Dialog></Modal>
    </ModalOverlay>
  );
}

function Choix({ icones, sujet, usage, valeur, choisir, fermer, importer }: PropsFenetre & { icones: Icones; importer: () => void }) {
  const { recherche, projet, utilisees } = icones;
  const [pris, setPris] = useState(valeur);
  const [texte, setTexte] = useState('');
  const [categorie, setCategorie] = useState('suggerees');
  const [style, setStyle] = useState<'trait' | 'plein'>(valeur?.endsWith('-filled') ? 'plein' : 'trait');
  const [limite, setLimite] = useState(TRANCHE);
  const liste = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const plein = style === 'plein';
  const demande = texte.trim();
  useEffect(() => { champ.current?.focus(); }, []);
  useEffect(() => { setLimite(TRANCHE); liste.current?.scrollTo?.(0, 0); }, [demande, categorie, style]);

  const siennes = useMemo(() => projet.map((i) => i.nom), [projet]);
  const categories = useMemo(() => {
    if (!recherche) return [];
    const compte = (noms: string[]) => (plein ? noms.filter(recherche.aUnePleine) : noms).length;
    return [
      { cle: 'suggerees', libelle: 'Suggérées', compte: null }, { cle: 'utilisees', libelle: 'Déjà utilisées', compte: utilisees.length }, { cle: 'projet', libelle: 'Icônes du projet', compte: siennes.length },
      { cle: 'toutes', libelle: 'Toutes', compte: compte(recherche.noms) }, ...recherche.categories.map((c) => ({ cle: c.cle, libelle: c.libelle, compte: compte(c.noms) })),
    ].filter((c, i) => i < 4 || c.compte);
  }, [recherche, utilisees, siennes, plein]);

  const blocs = useMemo((): Bloc[] => {
    if (!recherche) return [];
    const base = (n: string) => n.replace(/-filled$/, '');
    // Une icône du projet n'a qu'un dessin ; celle de la bibliothèque suit le style choisi, si elle l'a.
    const styler = (noms: string[]) => [...new Set(noms.flatMap((n) => (siennes.includes(n) ? [n] : !plein ? [base(n)] : recherche.aUnePleine(base(n)) ? [`${base(n)}-filled`] : [])))];
    const bloc = (titre: string, noms: string[]) => ({ titre, noms: styler(noms) });
    let l: Bloc[];
    if (demande) {
      const t = sansAccents(demande);
      const trouvees = styler(recherche.chercher(demande));
      l = [bloc('Icônes du projet', projet.filter((i) => sansAccents(i.label).includes(t)).map((i) => i.nom)), { titre: `${nombre(trouvees.length)} pour « ${demande} »`, noms: trouvees }];
    } else if (categorie === 'suggerees') l = [bloc(`D'après le nom « ${sujet} »`, recherche.chercher(sujet, true).slice(0, 18)), bloc('Icônes du projet', siennes), bloc('Déjà utilisées dans l\'application', utilisees.filter((n) => !siennes.includes(n))), bloc('Les plus courantes', COURANTES)];
    else if (categorie === 'utilisees') l = [bloc('Déjà utilisées dans l\'application', utilisees)];
    else if (categorie === 'projet') l = [bloc('Importées dans ce projet', siennes)];
    else if (categorie === 'toutes') l = [bloc('Toutes les icônes', recherche.noms)];
    else { const c = recherche.categories.find((x) => x.cle === categorie)!; l = [bloc(c.libelle, c.noms)]; }
    return l.filter((b) => b.noms.length);
  }, [recherche, demande, categorie, plein, sujet, projet, siennes, utilisees]);

  const cases = () => [...(liste.current?.querySelectorAll<HTMLElement>('[data-icone]') ?? [])];
  const aller = (e: KeyboardEvent) => {
    const toutes = cases();
    const i = toutes.indexOf(e.target as HTMLElement);
    if (i < 0) return;
    const colonnes = Math.max(1, getComputedStyle(toutes[i]!.parentElement!).gridTemplateColumns.split(' ').length);
    const pas = ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: colonnes, ArrowUp: -colonnes } as Record<string, number>)[e.key];
    if (!pas) return;
    e.preventDefault();
    if (i + pas < 0) champ.current?.focus(); else toutes[Math.min(toutes.length - 1, i + pas)]!.focus();
  };
  const changerCategorie = (c: string) => { setCategorie(c); setTexte(''); };
  const invite = !recherche ? null : !blocs.length && (
    <div className="icone-rien">
      <p>{demande ? `Aucune icône pour « ${demande} »${plein ? ' parmi les icônes pleines' : ''}.` : categorie === 'projet' ? 'Aucune icône importée dans ce projet.' : 'Aucune icône ici.'}</p>
      <p className="aide">{demande ? 'Essayez un mot plus courant, ou importez votre dessin.' : 'Un dessin SVG importé sert ensuite partout dans le projet.'}</p>
      <Bouton icone="image" onPress={importer}>Importer un SVG…</Bouton>
    </div>
  );
  let vues = 0;
  return (
    <>
      <div className="icone-tete"><Heading slot="title">Icône de « {sujet} »</Heading><BoutonIcone nom="Fermer" icone="fermer" onPress={fermer} /></div>
      <div className="icone-outils">
        <div className="icone-cherche"><Icone nom="chercher" /><input ref={champ} type="search" className="champ-controle" aria-label="Chercher une icône" placeholder="Chercher : camion, facture, congé…" autoComplete="off" value={texte} onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => { const premiere = cases()[0]; if (!premiere || (e.key !== 'ArrowDown' && !(e.key === 'Enter' && demande))) return; e.preventDefault(); if (e.key === 'Enter') setPris(premiere.dataset.icone!); premiere.focus(); }} /></div>
        <select className="champ-controle icone-categorie" aria-label="Catégorie" value={categorie} onChange={(e) => changerCategorie(e.target.value)}>{categories.map((c) => <option key={c.cle} value={c.cle}>{c.libelle}</option>)}</select>
        <Segmente label="Style" valeur={style} changer={setStyle} options={[{ valeur: 'trait', libelle: 'Au trait' }, { valeur: 'plein', libelle: 'Pleines' }]} />
        <Bouton icone="image" onPress={importer}>Importer un SVG…</Bouton>
      </div>
      <div className="icone-corps">
        <nav className="icone-categories" aria-label="Catégories">{categories.map((c, i) => <button key={c.cle} type="button" className={i === 4 ? 'est-separee' : undefined} aria-pressed={!demande && c.cle === categorie} onClick={() => changerCategorie(c.cle)}>{c.libelle}{c.compte !== null && <small>{nombre(c.compte)}</small>}</button>)}</nav>
        <div className="icone-liste" ref={liste} onKeyDown={aller} onScroll={(e) => { const z = e.currentTarget; if (z.scrollTop + z.clientHeight > z.scrollHeight - 400) setLimite((l) => (l < Math.max(0, ...blocs.map((b) => b.noms.length)) ? l + TRANCHE : l)); }}>
          <p className="sr" role="status">{demande && recherche ? `${nombre(blocs.reduce((n, b) => n + b.noms.length, 0))} icônes trouvées` : ''}</p>
          {icones.echec ? <p className="icone-rien">Les icônes n'ont pas pu être chargées. Rechargez la page.</p> : !recherche && <p className="icone-rien" role="status">Chargement des icônes…</p>}
          {invite}
          {blocs.map((b) => (
            <section key={b.titre} aria-label={b.titre}><h3>{b.titre}</h3><div className="icone-grille">
              {b.noms.slice(0, limite).map((n) => <button key={n} type="button" data-icone={n} tabIndex={vues++ ? -1 : 0} aria-pressed={n === pris} aria-label={icones.nomDe(n)} title={icones.nomDe(n)} onClick={() => setPris(n)} onDoubleClick={() => choisir(n)}><DessinDIcone icones={icones} nom={n} taille={24} /></button>)}
            </div></section>
          ))}
        </div>
        <aside className="icone-vue" aria-label="Aperçu">{pris ? <Vue icones={icones} nom={pris} sujet={sujet} usage={usage} /> : <p className="aide">Appuyez sur une icône pour la voir ici, comme dans l'application.</p>}</aside>
      </div>
      <div className="icone-pied">
        {valeur && <Bouton variante="nu" onPress={() => choisir(null)}>Sans icône</Bouton>}<span />
        <Bouton onPress={fermer}>Annuler</Bouton><Bouton variante="principal" empeche={pris ? null : 'Appuyez d\'abord sur une icône'} onPress={() => choisir(pris)}>Choisir cette icône</Bouton>
      </div>
    </>
  );
}

function Vue({ icones, nom, sujet, usage }: { icones: Icones; nom: string; sujet: string; usage: 'menu' | 'bouton' }) {
  return (
    <>
      <div className="icone-tailles">{[56, 24, 16].map((t) => <DessinDIcone key={t} icones={icones} nom={nom} taille={t} />)}</div>
      <h3>{icones.nomDe(nom)}</h3>
      <p className="aide">Dans l'application</p>
      <EnPlace usage={usage} sujet={sujet} dessin={(t) => <DessinDIcone icones={icones} nom={nom} taille={t} />} />
    </>
  );
}
interface PropsChoix {
  label: string;
  sujet: string;
  usage?: 'menu' | 'bouton';
  valeur: string | null;
  changer: (nom: string | null) => void;
  /** « prise » : le dessin seul, dans une ligne ; « champ » : son nom à côté, sous un libellé. */
  forme?: 'prise' | 'champ';
  labelCache?: boolean;
  lecture?: boolean;
  erreur?: string | null;
  aide?: ReactNode;
}
/** L'icône d'un élément : on la voit, et on appuie dessus pour la changer. */
export function ChoixIcone({ label, sujet, usage = 'menu', valeur, changer, forme = 'champ', labelCache, lecture, erreur, aide }: PropsChoix) {
  const [ouverte, setOuverte] = useState(false);
  const icones = useIcones();
  const nom = valeur ? icones.nomDe(valeur) : 'Sans icône';
  const choisir = (n: string | null) => { setOuverte(false); if (n !== valeur) changer(n); };
  const dessin = valeur ? <DessinDIcone icones={icones} nom={valeur} taille={18} /> : null;
  const fenetre = ouverte && <FenetreIcone {...{ sujet, usage, valeur }} choisir={choisir} fermer={() => setOuverte(false)} />;
  if (forme === 'prise') {
    if (lecture) return dessin ? <span className="prise-icone" role="img" aria-label={`${label} : ${nom}`}>{dessin}</span> : <span className="prise-icone" />;
    return <><Bulle texte={valeur ? 'Changer l\'icône' : 'Choisir une icône'}><Button className={`prise-icone est-geste${valeur ? '' : ' est-vide'}`} aria-label={`${label} : ${nom}`} onPress={() => setOuverte(true)}>{dessin ?? <Icone nom="plus" taille={14} />}</Button></Bulle>{fenetre}</>;
  }
  return (
    <div className="champ">
      <span className={labelCache ? 'sr' : 'champ-label'}>{label}</span>
      {lecture ? <p className="champ-lu champ-icone">{dessin}{nom}</p>
        : <Button className="champ-controle champ-icone" aria-label={`${label} : ${nom}. Changer`} onPress={() => setOuverte(true)}>{dessin ?? <Icone nom="plus" taille={14} />}<span>{nom}</span></Button>}
      {aide && <p className="aide">{aide}</p>}
      {erreur && <p className="champ-erreur" role="alert">{erreur}</p>}
      {fenetre}
    </div>
  );
}

/** La même, qui s'enregistre dès le choix. */
export function ProprieteIcone({ element, op, ...reste }: Omit<PropsChoix, 'changer' | 'lecture' | 'erreur'> & { element: Element; op: (nom: string | null) => AFaire }) {
  const fermee = useLecture();
  const [erreur, setErreur] = useState<string | null>(null);
  // Le choix se montre dès le geste, et revient en arrière si le serveur le refuse.
  const [attente, setAttente] = useState<{ v: string | null } | null>(null);
  const changer = async (v: string | null) => {
    setErreur(null);
    setAttente({ v });
    try { await saisir(element, op(v), { libelle: reste.label, valeur: v ?? '' }); } catch (e) { setErreur((e as Error).message); } finally { setAttente(null); }
  };
  return <ChoixIcone {...reste} valeur={attente ? attente.v : reste.valeur} lecture={Boolean(fermee)} erreur={erreur} changer={(v) => void changer(v)} />;
}
