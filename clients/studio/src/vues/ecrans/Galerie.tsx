// Les écrans du projet en images (maquette UX-EC) : chacun tel que le voit une personne du jeu d'essai. L'image d'un
// écran ne se demande que lorsqu'il arrive à l'affichage.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { appeler } from '../../api/client';
import { useIndex } from '../../api/requetes';
import { Alerte, Bouton, LienBouton, pluriel, sansAccents, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { useLecture } from '../../atelier/saisie';
import { aller } from '../../cadre/route';
import { creerMagasin, useMagasin } from '../../magasin';
import { MODELES } from '../../metier/ecrans';
import { useJetons, Vignette } from '../../metier/Rendu';
import { adresseAtelier, adresseComparaison, fenetre, nomCourt } from './commun';
import { creerUnEcran } from './Fenetres';

interface Vu { module: string; fonctionnalite: string; ecran: string; modele: string | null; persona: string | null; voient: string[] }
interface Donnees { indisponible?: string; personas: { id: string; label: string }[]; ecrans: Vu[]; aCorriger: Record<string, number> }
const cleDe = (e: Vu) => `${e.module}/${e.fonctionnalite}/${e.ecran}`;
const AUTRE = 'autre';
const A_CORRIGER = 'a-corriger';
const TOUS = '';

/** Filtres et place dans la page : retrouvés en revenant d'un écran. */
const filtres = creerMagasin<{ texte: string; type: string; personne: string }>({ texte: '', type: TOUS, personne: TOUS });
let hauteur = 0;

function Image({ e, jetons, prete }: { e: Vu; jetons: string; prete: boolean }) {
  const place = useRef<HTMLDivElement>(null);
  const [vue, setVue] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { setVue(true); o.disconnect(); } }, { rootMargin: '120px' });
    o.observe(place.current!);
    return () => o.disconnect();
  }, []);
  const { data } = useQuery({ queryKey: ['vignette', cleDe(e)], enabled: vue && prete, placeholderData: (avant) => avant, queryFn: () => appeler<{ rendu: string }>('GET', `/api/ecrans/vignette?${new URLSearchParams({ module: e.module, fonctionnalite: e.fonctionnalite, ecran: e.ecran })}`) });
  return <div className="vignette" ref={place} aria-hidden="true">{data && <Vignette html={data.rendu} jetons={jetons} />}</div>;
}

export function Galerie({ module, choix }: { module: string | null; choix: ReactNode }) {
  const { data: index } = useIndex();
  const { data: lue, error } = useQuery({ queryKey: ['galerie-ecrans'], queryFn: () => appeler<Donnees>('GET', '/api/ecrans/galerie'), placeholderData: (avant) => avant });
  const fermee = useLecture();
  const jetons = useJetons();
  const f = useMagasin(filtres);
  const regler = (x: Partial<typeof f>) => filtres.poser({ ...f, ...x });
  const racine = useRef<HTMLDivElement>(null);
  const prete = Boolean(index);
  useLayoutEffect(() => { const c = racine.current?.closest('.cadre-contenu'); if (!prete || !c) return undefined; c.scrollTop = hauteur; const noter = () => { hauteur = c.scrollTop; }; c.addEventListener('scroll', noter); return () => c.removeEventListener('scroll', noter); }, [prete]);
  if (error) return <div className="page"><Alerte ton="erreur" titre="La galerie ne peut pas s'afficher"><p>{(error as Error).message}</p></Alerte></div>;
  if (!index) return <div className="page"><Silhouette annonce="Les écrans se préparent…" /></div>;

  const modules = index.modules.filter((m) => m.fonctionnalites?.length);
  const titres = new Map<string, { titre: string; fonctionnalite: string }>(modules.flatMap((m) => (m.fonctionnalites ?? []).flatMap((x) => (x.ecrans ?? []).map((e) => [`${m.nom}/${x.nom}/${e.nom}`, { titre: e.label, fonctionnalite: x.label }] as const))));
  // Les titres sont déjà là : la page se dessine sans attendre de savoir qui voit quoi.
  const data: Donnees = lue ?? { personas: [], aCorriger: {}, ecrans: [...titres.keys()].map((cle) => { const [m, x, e] = cle.split('/') as [string, string, string]; return { module: m, fonctionnalite: x, ecran: e, modele: null, persona: null, voient: [] }; }) };
  const typeDe = (e: Vu) => (e.modele && MODELES[e.modele] ? e.modele : AUTRE);
  const duModule = data.ecrans.filter((e) => titres.has(cleDe(e)) && (!module || e.module === module));
  const cherche = sansAccents(f.texte);
  const trouves = duModule.filter((e) => { const t = titres.get(cleDe(e))!; return !cherche || sansAccents(`${t.titre} ${t.fonctionnalite}`).includes(cherche); });
  const estDuType = (e: Vu, t: string) => t === TOUS || !lue || (t === A_CORRIGER ? Boolean(data.aCorriger[cleDe(e)]) : typeDe(e) === t);
  const types = [[TOUS, 'Tous'], ...Object.entries(MODELES), [AUTRE, 'Autre'], [A_CORRIGER, 'À corriger']].map(([valeur, libelle]) => ({ valeur, libelle, n: trouves.filter((e) => estDuType(e, valeur)).length })).filter((t) => t.valeur === TOUS || t.n > 0 || t.valeur === f.type);
  const montres = trouves.filter((e) => estDuType(e, f.type));
  const personne = data.personas.find((p) => p.id === f.personne);
  const nomDe = (id: string | null) => data.personas.find((p) => p.id === id)?.label;
  const total = duModule.length;
  return (
    <div className="galerie" ref={racine}>
      <header className="page-tete"><div><h1 tabIndex={-1}>Écrans</h1></div><div className="gestes">
        {choix}
        {total > 0 && <Bouton onPress={() => fenetre.poser({ sorte: 'maquettes' })}>Maquettes à montrer</Bouton>}
        {!fermee && <Bouton variante="principal" icone="plus" onPress={() => creerUnEcran(module ?? modules[0]?.nom)}>Créer un écran</Bouton>}
      </div></header>
      {data.indisponible && <Alerte ton="attention" titre="Images sans données"><p>{data.indisponible}.</p></Alerte>}
      {total > 0 && (
        <div className="galerie-filtres">
          <ChampTexte label="Trouver un écran" labelCache valeur={f.texte} changer={(texte) => regler({ texte })} invite="Trouver un écran" />
          {modules.length > 1 && <ChampChoix label="Module" labelCache valeur={module ?? TOUS} options={[{ valeur: TOUS, libelle: 'Tous les modules' }, ...modules.map((m) => ({ valeur: m.nom, libelle: m.label }))]} changer={(m) => aller(m ? `#/modele/ecrans/${m}` : '#/modele/ecrans', { remplacer: true })} />}
          {data.personas.length > 1 && <ChampChoix label="Personne" labelCache valeur={personne?.id ?? TOUS} options={[{ valeur: TOUS, libelle: 'Tout le monde' }, ...data.personas.map((p) => ({ valeur: p.id, libelle: `Ce que voit ${p.label}` }))]} changer={(p) => regler({ personne: p })} />}
          {lue && <div className="galerie-types" role="group" aria-label="Type d'écran">{types.map((t) => <button key={t.valeur} type="button" aria-pressed={t.valeur === f.type} onClick={() => regler({ type: t.valeur })}>{t.libelle} <small>{t.n}</small></button>)}</div>}
        </div>
      )}
      <p className="sr" role="status">{lue && pluriel(montres.length, 'écran affiché', 'écrans affichés')}</p>
      {modules.filter((m) => !module || m.nom === module).map((m) => {
        const groupes = (m.fonctionnalites ?? []).map((x) => ({ x, ecrans: montres.filter((e) => e.module === m.nom && e.fonctionnalite === x.nom) })).filter((g) => g.ecrans.length);
        if (!groupes.length) return null;
        return (
          <section key={m.nom} aria-label={m.label}>
            {modules.length > 1 && <h2>{m.label}</h2>}
            <div className="galerie-groupes">{groupes.map(({ x, ecrans }) => (
              <section key={x.nom} className="galerie-groupe" aria-labelledby={`g-${m.nom}-${x.nom}`}>
                <h3 id={`g-${m.nom}-${x.nom}`}>{x.label} <small>{ecrans.length}</small></h3>
                <ul className="cartes">{ecrans.map((e) => {
                  const hors = personne && !e.voient.includes(personne.id);
                  const n = data.aCorriger[cleDe(e)];
                  const element = { sorte: 'ecran', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.ecran };
                  const vu = hors ? `${nomCourt(personne.label)} n'y a pas accès` : e.persona ? `Vu par ${nomCourt(nomDe(e.persona))}` : data.indisponible ? 'Sans données' : e.voient.length ? 'Aucun dossier à montrer' : 'Personne n\'y a accès';
                  return (
                    <li key={cleDe(e)} className={`carte-ecran${hors ? ' est-hors' : ''}`}>
                      <Image e={e} jetons={jetons} prete={Boolean(lue)} />
                      <a href={adresseAtelier(element, personne && !hors ? personne.id : e.persona)}>{titres.get(cleDe(e))!.titre}</a>
                      <small>{lue ? <>{MODELES[e.modele ?? ''] ?? 'Écran'} · {vu}</> : <>&nbsp;</>}</small>
                      {n > 0 && <mark>{n > 1 ? `${n} points à corriger` : 'À corriger'}</mark>}
                      {e.voient.length > 1 && <a className="carte-comparer" href={adresseComparaison(element, personne && !hors ? personne.id : e.persona)} aria-label={`Comparer « ${titres.get(cleDe(e))!.titre} » pour deux personnes`}>Comparer</a>}
                    </li>
                  );
                })}</ul>
              </section>
            ))}</div>
          </section>
        );
      })}
      {total === 0 ? <Vide titre="Aucun écran" action={!fermee && modules.length === 0 && <LienBouton href="#/modele/regles">Créer une fonctionnalité</LienBouton>}><p>Partez d'un modèle : une liste, un formulaire, un tableau de bord.</p></Vide>
        : montres.length === 0 && <Vide titre="Aucun écran ne correspond" action={<Bouton onPress={() => regler({ texte: '', type: TOUS })}>Tout montrer</Bouton>} />}
    </div>
  );
}
