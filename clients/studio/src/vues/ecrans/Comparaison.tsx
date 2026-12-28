// Le même écran, et si possible le même dossier, vu par deux personnes côte à côte (maquette UX-EC) : ce qui diffère est
// entouré, puis dit en clair avec sa raison. Rien ne s'écrit ici.
import { useEffect, useMemo, useState } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche } from '../../api/requetes';
import type { Element, Fiche } from '../../api/types';
import { Alerte, LienBouton, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { useLecture } from '../../atelier/saisie';
import { useMenuReplie } from '../../cadre/Cadre';
import { aller, useRoute } from '../../cadre/route';
import { SelonFiche } from '../../gabarits';
import { comparer, dossiersCommuns, type Ecart } from '../../metier/comparer';
import { elementEcran, marquesDe, raisonAbsent, sujetDe, trouver, typeDe } from '../../metier/ecrans';
import { Rendu } from '../../metier/Rendu';
import { BarreEcran } from './Atelier';
import { usePersonne } from './Fiche';
import { ChoixPersonne } from './Personne';
import { adresseAtelier, adresseComparaison, choisir, nomCourt, useApercu, type PersonneApercu } from './commun';

const memeRoles = (a?: PersonneApercu, b?: PersonneApercu) => [...(a?.roles ?? [])].sort().join() === [...(b?.roles ?? [])].sort().join();

function Corps({ f }: { f: Fiche }) {
  const element = elementEcran(f);
  const r = useRoute();
  const fermee = useLecture();
  const [demandee] = usePersonne();
  const [page, setPage] = useState<string | null>(null);
  const premiere = useApercu(element, demandee, page);
  const gens = premiere.data?.personas ?? [];
  const un = demandee ?? premiere.data?.persona ?? null;
  // La seconde personne, sans choix : d'autres rôles d'abord, et un dossier que les deux peuvent ouvrir.
  const [rang, setRang] = useState(0);
  const voient = gens.filter((p) => p.visibles && p.id !== un);
  const moi = gens.find((x) => x.id === un);
  const candidats = [...voient.filter((p) => !memeRoles(p, moi)), ...voient.filter((p) => memeRoles(p, moi))].slice(0, 5);
  const avec = r.requete.get('avec');
  const deux = avec ?? (candidats[rang] ?? candidats[0] ?? gens.find((p) => p.id !== un))?.id ?? null;
  // Sans dossier demandé, chacune ouvrirait le sien : on montre le premier que les deux peuvent ouvrir.
  const seconde = useApercu(element, deux, page);
  const ea = premiere.data?.persona === un ? premiere.data?.ecrans?.[0] : undefined;
  const eb = seconde.data?.persona === deux ? seconde.data?.ecrans?.[0] : undefined;
  const communs = dossiersCommuns(ea?.dossiers, eb?.dossiers);
  const [fa, fb] = [ea?.fichier, eb?.fichier];
  const neuf = (x?: string) => Boolean(x?.endsWith('--nouveau.html'));
  const suivant = Boolean(!avec && page === null && rang < candidats.length && ea?.dossiers && !neuf(fa) && eb && !communs.some((d) => !neuf(d.page)));
  const aligner = !suivant && page === null && communs.length > 0 && fa !== fb ? communs[0].page : null;
  // Un autre choix de personnes peut faire perdre le dossier montré : on repart du leur.
  const perdu = page !== null && Boolean(ea && eb) && !premiere.isFetching && !seconde.isFetching && communs.length > 0 && !communs.some((d) => d.page === page);
  useEffect(() => { if (perdu) setPage(null); else if (suivant) setRang((n) => n + 1); else if (aligner) setPage(aligner); }, [perdu, suivant, aligner, rang]);
  const separes = Boolean(ea?.dossiers?.length && eb?.dossiers?.length && !communs.length);
  const prets = !perdu && !suivant && !aligner && !premiere.isFetching && !seconde.isFetching;
  const ecarts = useMemo(() => (ea?.rendu && eb?.rendu && prets ? comparer(ea.rendu, eb.rendu) : null), [ea?.rendu, eb?.rendu, prets]);
  const marques = useMemo(() => [0, 1].map((i) => (ecarts ?? []).filter((e) => e.sorte !== 'seul' || e.chez === i).map((e) => e.pointeur)), [ecarts]);
  const poser = (cote: 0 | 1) => (id: string) => { const [a, b] = cote === 0 ? [id, id === deux ? un : deux] : [id === un ? deux : un, id]; aller(adresseComparaison(element, a, b), { remplacer: true }); };
  const nom = (i: 0 | 1) => nomCourt(gens.find((p) => p.id === [un, deux][i])?.label);
  const objet = f.entite ? (String(f.entite).includes(':') ? f.entite : `${f.module}:${f.entite}`) : undefined;
  const expliquer = (personne: string | null) => adresseDe({ sorte: 'explication', personne, objet } as any)!;

  const phrase = (e: Ecart) => {
    const c = trouver(f, e.pointeur);
    if (!c) return null;
    const absente = e.chez === 0 ? 1 : 0;
    const marquesBloc = e.sorte === 'contenu' ? [] : marquesDe(f, c);
    return (
      <li key={`${e.pointeur} ${e.sorte}`}>
        <b>{sujetDe(c)}</b>
        <span>{e.sorte === 'seul' ? `${nom(e.chez!)} le voit, pas ${nom(absente)}.` : e.sorte === 'lecture' ? `${nom(e.chez!)} peut le remplir ; ${nom(absente)} le lit seulement.` : ['table', 'list'].includes(typeDe(c)!) ? 'Pas les mêmes lignes : chacune ne lit que celles auxquelles elle a droit.' : 'Pas la même valeur.'}</span>
        {e.sorte === 'seul' && <small>{marquesBloc.length ? marquesBloc.join(' ; ') : raisonAbsent(f, c)}</small>}
        {!fermee && <button type="button" className="lien-bouton" onClick={() => { choisir(f, e.pointeur); aller(adresseAtelier(element, un)); }}>Régler</button>}
      </li>
    );
  };
  const cote = (i: 0 | 1) => {
    const [requete, ecran] = i === 0 ? [premiere, ea] : [seconde, eb];
    const p = gens.find((x) => x.id === [un, deux][i]);
    return (
      <article key={i} aria-label={p?.label}>
        <ChoixPersonne label={i === 0 ? 'À gauche' : 'À droite'} personnes={gens} valeur={[un, deux][i]} changer={poser(i)} />
        {ecran?.rendu ? <div className="toile est-seule"><Rendu html={ecran.rendu} titre={`${f.label} · ${p?.label}`} marques={marques[i]} /></div>
          : requete.isFetching ? <Silhouette annonce="L'écran se prépare…" />
            : <Alerte titre={p?.visibles ? `${p.label} n'a aucun dossier à voir ici` : `${p?.label ?? 'Cette personne'} n'ouvre pas cet écran`}><p><a href={expliquer(p?.id ?? null)}>Expliquer ses droits</a></p></Alerte>}
      </article>
    );
  };
  if (premiere.data?.indisponible) return <><BarreEcran f={f} /><section className="atelier-scene"><Alerte ton="attention" titre="Pas d'aperçu avec le jeu d'essai"><p>{premiere.data.indisponible}.</p></Alerte></section></>;
  return (
    <div className="atelier est-comparaison">
      <BarreEcran f={f} fin={<LienBouton href={adresseAtelier(element, un)} variante="principal" icone="crayon">Composer</LienBouton>}>
        {communs.length > 1 && <div className="atelier-choix"><ChampChoix label="Dossier montré" labelCache valeur={page ?? fa ?? null} options={communs.map((d) => ({ valeur: d.page, libelle: d.label }))} changer={setPage} /></div>}
      </BarreEcran>
      <section className="atelier-scene" tabIndex={0} aria-label="Les deux vues">
        {premiere.error ? <Alerte ton="erreur" titre="L'écran ne peut pas être montré"><p>{(premiere.error as Error).message}</p></Alerte>
          : premiere.data && gens.length < 2 ? <Vide titre="Il faut deux personnes au jeu d'essai" action={<LienBouton href="#/modele/essai">Ouvrir le jeu d'essai</LienBouton>}><p>Ajoutez une personne avec un autre rôle pour comparer.</p></Vide>
            : <div className="comparer">{cote(0)}{cote(1)}</div>}
      </section>
      <aside className="atelier-droite" aria-label="Ce qui diffère">
        <h2>Ce qui diffère</h2>
        {separes && <Alerte titre="Pas le même dossier"><p>Ces deux personnes n'ont aucun dossier en commun : chacune est montrée avec l'un des siens.</p></Alerte>}
        {ecarts === null ? <p className="aide">{prets ? 'Il faut deux personnes qui ouvrent cet écran.' : 'Comparaison en cours…'}</p>
          : ecarts.length === 0 ? <p>{nom(0)} et {nom(1)} voient le même écran.</p>
            : <><p className="aide">{ecarts.length > 1 ? `${ecarts.length} différences, entourées` : 'Une différence, entourée'} dans l'écran.</p><ul className="ecarts">{ecarts.map(phrase)}</ul></>}
        {objet && <p className="aide">Les droits se décident par rôle : <a href={expliquer(un)}>expliquer ceux de {nom(0)}</a>{deux && <>, <a href={expliquer(deux)}>ceux de {nom(1)}</a></>}.</p>}
      </aside>
    </div>
  );
}

export default function Comparaison({ element }: { element: Element }) {
  useMenuReplie();
  return <SelonFiche requete={useFiche(element)} retour="#/modele/ecrans">{(f) => <Corps f={f} />}</SelonFiche>;
}
