// « Texte » : ce qui a été demandé, avec ses mots, en face des exigences qui le reprennent ; l'exigence choisie se lit et
// se règle à droite. Une phrase que rien ne reprend se voit, et devient une exigence d'un geste ; des mots sélectionnés aussi.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Bouton, Marque, MenuActions } from '../../atelier/base';
import { useLecture, useSaisie } from '../../atelier/saisie';
import { numeroSuivant, VERDICTS, type Exigence, type Hypothese, type ScenarioCite } from '../../metier/besoin';
import { nette } from '../../metier/decoupe';
import { useLibelleModule } from '../../metier/Liens';
import { etatDePhrase, exigencesParPhrase, morceauxDuTexte, type EtatPhrase } from '../../metier/texteBesoin';
import { BESOIN } from './commun';
import { DetailExigence, EtatExigence, TexteExigence, useGestesExigence } from './Exigence';

const ETATS: Record<EtatPhrase, string> = { oubliee: 'aucune exigence ne la reprend', 'a-revoir': 'à revoir', 'non-jouee': 'non jouée', tenue: 'tenue' };
interface Props { besoin: { enonce: string | null; exigences: Exigence[]; hypotheses: Hypothese[]; scenarios: ScenarioCite[] }; /** Exigences que gardent la recherche, le filtre et l'ordre. */ groupes: { module: string | null; exigences: Exigence[] }[]; visee: string | null; modifier?: () => void }

export function Lire({ besoin: b, groupes, visee, modifier }: Props) {
  const fermee = useLecture();
  const module = useLibelleModule();
  const { occupe, saisir } = useSaisie(BESOIN);
  const [voulue, setVoulue] = useState<string | null>(visee);
  const [phrase, setPhrase] = useState<number | null>(null);
  const fiche = useRef<HTMLElement>(null);
  const texte = useRef<HTMLElement>(null);
  const morceaux = useMemo(() => morceauxDuTexte(b.enonce ?? ''), [b.enonce]);
  const phrases = useMemo(() => morceaux.filter((m) => m.phrase !== null).map((m) => m.texte), [morceaux]);
  const reprises = useMemo(() => exigencesParPhrase(phrases, b.exigences), [phrases, b.exigences]);
  const par = new Map(b.exigences.map((e) => [e.id, e]));
  // Le texte a pu changer depuis : une phrase disparue ne filtre plus rien.
  const lue = phrase !== null && phrase < phrases.length ? phrase : null;
  const deLaPhrase = lue === null ? null : reprises[lue]!.map((id) => par.get(id)!);
  const montrees = deLaPhrase ?? groupes.flatMap((g) => g.exigences);
  const choisie = par.get(voulue ?? '') ?? montrees[0] ?? b.exigences[0]!;
  const oubliees = reprises.filter((l) => !l.length).length;
  const ajoutees = b.exigences.length - new Set(reprises.flat()).size;

  useEffect(() => { if (visee) { setVoulue(visee); setPhrase(null); fiche.current?.focus({ preventScroll: true }); fiche.current?.scrollIntoView({ block: 'nearest' }); } }, [visee]);
  const choisir = (id: string) => {
    setVoulue(id);
    // Le haut du détail reste en vue, même choisi depuis le bas d'une longue liste.
    requestAnimationFrame(() => fiche.current?.querySelector('h3')?.scrollIntoView({ block: 'nearest' }));
    // Les colonnes sont l'une sous l'autre : on y mène.
    if (fiche.current && texte.current && fiche.current.offsetLeft === texte.current.offsetLeft) requestAnimationFrame(() => { fiche.current?.focus({ preventScroll: true }); fiche.current?.scrollIntoView({ block: 'start' }); });
  };
  const lirePhrase = (i: number) => { setPhrase(i === lue ? null : i); const premiere = reprises[i]![0]; if (premiere) setVoulue(premiere); };
  const creer = async (dit: string) => {
    const identifiant = numeroSuivant(b, 'E');
    if (await saisir({ op: 'ajouterExigence', identifiant, texte: nette(dit) })) { setVoulue(identifiant); setPhrase(null); }
  };
  const selection = useSelection(texte, !fermee);
  const ligne = (e: Exigence) => (
    <li key={e.id}><button type="button" className="lire-ligne" aria-current={e.id === choisie.id || undefined} data-choix={e.id} onClick={() => choisir(e.id)}><span className="exigence-id">{e.id}</span><span>{e.texte}</span><Marque ton={VERDICTS[e.verdict].ton}>{VERDICTS[e.verdict].libelle}</Marque></button></li>
  );
  return (
    <div className="lire">
      <section className="lire-texte" ref={texte} aria-labelledby="lire-demande"><div className="lire-colle">
        <div className="lire-tete"><h3 id="lire-demande">Ce qui a été demandé</h3>{modifier && <Bouton petit variante="nu" icone="crayon" onPress={modifier}>{b.enonce ? 'Modifier' : 'Écrire'}<span className="sr"> le texte du besoin</span></Bouton>}</div>
        {b.enonce ? (
          <>
            <div className="lire-mots" data-mots="">
              {morceaux.map((m, i) => {
                if (m.phrase === null) return <span key={i}>{m.texte}</span>;
                const p = m.phrase;
                const etat = etatDePhrase(reprises[p]!.map((id) => par.get(id)!));
                const reprise = lue === null ? reprises[p]!.includes(choisie.id) : lue === p;
                return <span key={i} role="button" tabIndex={0} className={`phrase est-${etat}${reprise ? ' est-visee' : ''}`} aria-pressed={lue === p} aria-label={`${m.texte} (${reprises[p]!.length ? `${reprises[p]!.join(', ')}, ` : ''}${ETATS[etat]})`} data-phrase={p}
                  onClick={() => { if (getSelection()?.isCollapsed ?? true) lirePhrase(p); }} onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); lirePhrase(p); } }}>{m.texte}</span>;
              })}
            </div>
            <ul className="lire-legende" aria-hidden="true">{(['tenue', 'non-jouee', 'a-revoir', 'oubliee'] as const).filter((x) => reprises.some((l) => etatDePhrase(l.map((id) => par.get(id)!)) === x)).map((x) => <li key={x}><i className={`phrase est-${x}`} />{ETATS[x].charAt(0).toUpperCase() + ETATS[x].slice(1)}</li>)}</ul>
            <p className="aide">{oubliees ? `${oubliees} phrase${oubliees > 1 ? 's' : ''} sans exigence : un oubli, ou du contexte. ` : ''}{ajoutees ? `${ajoutees} exigence${ajoutees > 1 ? 's' : ''} absente${ajoutees > 1 ? 's' : ''} du texte. ` : ''}Le studio rapproche les mots : une exigence très reformulée peut lui échapper.{!fermee && ' Sélectionnez des mots du texte pour en faire une exigence.'}</p>
          </>
        ) : <p className="aide">Le texte d'origine n'est pas dans le projet. Écrivez-le ou collez-le : le studio montrera ce que les exigences en reprennent.</p>}
      </div></section>
      <section className="lire-liste" aria-labelledby="lire-liste">
        <div className="lire-tete"><h3 id="lire-liste">{deLaPhrase ? 'De cette phrase' : 'Exigences'}</h3>{deLaPhrase && <Bouton petit variante="nu" onPress={() => setPhrase(null)}>Toutes les exigences</Bouton>}</div>
        {deLaPhrase ? (
          deLaPhrase.length ? <ul>{deLaPhrase.map(ligne)}</ul> : <><p>Aucune exigence ne semble reprendre cette phrase.</p><p className="aide">Une phrase de contexte n'en a pas besoin.</p>{!fermee && <Bouton variante="principal" isDisabled={occupe} onPress={() => void creer(phrases[lue!]!)}>En faire une exigence</Bouton>}</>
        ) : groupes.map((g) => (g.module === null && groupes.length === 1 ? <ul key="toutes">{g.exigences.map(ligne)}</ul> : <section key={g.module ?? ''} aria-label={g.module ? module(g.module) : 'Reliées à rien'}><h4>{g.module ? module(g.module) : 'Reliées à rien'}</h4><ul>{g.exigences.map(ligne)}</ul></section>))}
      </section>
      <section className="lire-fiche" ref={fiche} tabIndex={-1} aria-label={`Exigence ${choisie.id}`}><div className="lire-colle"><FicheExigence key={choisie.id} e={choisie} scenarios={b.scenarios} hypotheses={b.hypotheses} dite={b.enonce ? reprises.some((l) => l.includes(choisie.id)) : null} /></div></section>
      {selection && <div className="lire-bulle" style={{ left: selection.x, top: selection.y }} onPointerDown={(ev) => ev.preventDefault()}><Bouton variante="principal" petit isDisabled={occupe} onPress={() => { getSelection()?.removeAllRanges(); void creer(selection.texte); }}>En faire une exigence</Bouton></div>}
    </div>
  );
}

function FicheExigence({ e, scenarios, hypotheses, dite }: { e: Exigence; scenarios: ScenarioCite[]; hypotheses: Hypothese[]; dite: boolean | null }) {
  const { fermee, actions, precisent, fenetres, relier, ecrire } = useGestesExigence({ e, scenarios, hypotheses });
  return (
    <>
      <div className="lire-tete"><h3>Exigence {e.id}</h3>{actions.length > 0 && <MenuActions compact sujet={`Exigence ${e.id}`} actions={actions} />}</div>
      <TexteExigence e={e} />
      <p className="lire-etat"><EtatExigence e={e} />{dite !== null && <span className="aide">{dite ? 'Dite dans le texte d\'origine' : 'Absente du texte d\'origine'}</span>}</p>
      <div className="traces">
        {!e.elements.length && <p className="aide">Rien ne la réalise encore.</p>}
        {!e.scenarios.length && <p className="aide">Aucun scénario ne la vérifie.</p>}
        <DetailExigence e={e} precisent={precisent} />
      </div>
      {!fermee && <div className="gestes"><Bouton onPress={relier}>Relier…</Bouton>{ecrire && <Bouton onPress={ecrire}>Écrire un scénario…</Bouton>}</div>}
      {fenetres}
    </>
  );
}

/** Les mots sélectionnés dans le texte, et où poser le bouton qui en fait une exigence. */
function useSelection(zone: React.RefObject<HTMLElement | null>, actif: boolean) {
  const [vue, setVue] = useState<{ texte: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!actif) return undefined;
    const lire = () => {
      const s = getSelection();
      const mots = zone.current?.querySelector('[data-mots]');
      const texte = s && !s.isCollapsed && mots?.contains(s.anchorNode) && mots.contains(s.focusNode) ? s.toString().replace(/\s+/g, ' ').trim() : '';
      if (!s || texte.split(' ').length < 2) { setVue(null); return; }
      const r = s.getRangeAt(0).getBoundingClientRect();
      setVue({ texte, x: Math.max(8, Math.min(innerWidth - 190, r.left)), y: Math.max(8, Math.min(innerHeight - 48, r.bottom + 6)) });
    };
    document.addEventListener('selectionchange', lire);
    addEventListener('scroll', lire, true);
    return () => { document.removeEventListener('selectionchange', lire); removeEventListener('scroll', lire, true); };
  }, [zone, actif]);
  return vue;
}
