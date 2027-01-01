// Une condition, une phrase (docs/conception-aider-l-analyste.md, section 1) : les mêmes lignes partout où une condition
// s'écrit, et ce qu'elles donnent sur le jeu d'essai, à chaque changement.
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { appeler } from '../../api/client';
import { champDe, cheminsLisibles, familleDe, natureDe, TROU } from '../../../../../src/studio/composeur-regle.js';
import { aMontrer, arbreDeLaPhrase, choixDe, ECARTS_EN_JOURS, ligneDuChamp, sEcrit, surChoix, valeursOffertes } from '../../../../../src/studio/phrase-condition.js';
import { Alerte, Bouton, BoutonIcone } from '../../atelier/base';
import { ChampChoix, ChampEtiquettes, ChampTexte, lireTexte, type Option, type TypeTexte } from '../../atelier/champs';
import { Icone } from '../../atelier/Icone';
import { useVocabulaire } from '../composeur/Composeur';
import type { Champ, Essai, Noeud, VocabulaireDeRegle } from '../composeur/contexte';
import { phraseComplete, type Ligne } from '../regles';
import './condition.css';

export const LIGNES_MAX = 3;

/** Champs qu'une phrase peut regarder : ceux de l'objet, et ceux des enregistrements auxquels il est relié. */
const champsOfferts = (voc: VocabulaireDeRegle, profondeur: number): Option[] => (cheminsLisibles(voc, voc.objet, { profondeur, plusieurs: false }) as { chemin: string; label: string; champ: Champ }[])
  .filter((x) => familleDe(x.champ.type) !== 'fichier' && x.chemin !== 'id').map((x) => ({ valeur: x.chemin, libelle: x.label }));
/** Première ligne d'une phrase neuve : le premier champ de l'objet. */
export const premiereLigne = (voc: VocabulaireDeRegle): Ligne[] => { const c = champsOfferts(voc, 1)[0]; return c ? [ligneDuChamp(voc, voc.objet, c.valeur) as Ligne] : []; };

const TYPES: Record<string, TypeTexte> = { nombre: 'nombre', date: 'date', instant: 'dateHeure', heure: 'heure' };
const FIXE = 'fixe';
const meme = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Valeur comparée : écrite, choisie dans une liste, ou prise ailleurs (aujourd'hui, un autre champ, un paramètre). */
function Valeur({ voc, l, n, label, changer, erreur }: { voc: VocabulaireDeRegle; l: Ligne; n: Noeud | undefined; label: string; changer: (n: Noeud) => void; erreur?: boolean }) {
  const nature = natureDe({ v: 'champ', chemin: l.champ }, voc, voc.objet) as { famille: string; valeurs?: Champ['valeurs'] };
  const offertes = valeursOffertes(voc, voc.objet, l) as { cle: string; libelle: string; n: Noeud }[];
  const prise = offertes.find((x) => meme(x.n, n));
  const [faute, setFaute] = useState<string | null>(null);
  const manque = erreur && (!n || n.v === 'trou') ? 'Ce champ est obligatoire.' : null;
  if (nature.valeurs?.length) {
    const options: Option[] = [...nature.valeurs.map((v) => ({ valeur: `=${v.code}`, libelle: v.label })), ...offertes.map((x) => ({ valeur: x.cle, libelle: x.libelle }))];
    return <ChampChoix labelCache label={label} valeur={prise?.cle ?? (n?.v === 'constante' ? `=${n.valeur}` : null)} erreur={manque} options={options} changer={(v: string) => changer(v.startsWith('=') ? { v: 'constante', valeur: v.slice(1) } : offertes.find((x) => x.cle === v)!.n)} />;
  }
  const ecrite = sEcrit(voc, voc.objet, l.champ);
  const type = TYPES[nature.famille] ?? 'texte';
  return <>
    {ecrite && !prise && <ChampTexte key={l.champ} labelCache label={label} type={type} requis valeur={n?.v === 'constante' ? String(n.valeur) : ''} erreur={faute ?? manque} changer={(t) => {
      if (!t.trim()) { setFaute(null); changer(TROU); return; }
      const lu = lireTexte(t, { type });
      setFaute(lu.erreur ?? null);
      changer(lu.erreur || lu.valeur === null || lu.valeur === undefined ? TROU : { v: 'constante', valeur: lu.valeur });
    }} />}
    {offertes.length > 0 && <ChampChoix labelCache label={ecrite ? `${label} : d'où elle vient` : label} valeur={prise?.cle ?? (ecrite ? FIXE : null)} erreur={ecrite ? null : manque} options={[...(ecrite ? [{ valeur: FIXE, libelle: 'à écrire ici' }] : []), ...offertes.map((x) => ({ valeur: x.cle, libelle: x.libelle }))]} changer={(v: string) => { setFaute(null); changer(v === FIXE ? TROU : offertes.find((x) => x.cle === v)!.n); }} />}
  </>;
}

const Jours = ({ n, changer, erreur }: { n: number | null | undefined; changer: (n: number | null) => void; erreur?: boolean }) => (
  <span className="est-jours"><ChampTexte labelCache label="Nombre de jours" type="nombre" requis valeur={n === null || n === undefined ? '' : String(n)} erreur={erreur && typeof n !== 'number' ? 'Combien ?' : null} changer={(t) => { const v = lireTexte(t, { type: 'nombre' }).valeur; changer(Number.isInteger(v) && v >= 0 ? v : null); }} /> jours</span>
);

/** Lignes d'une condition : ce qu'on regarde, la comparaison, la valeur ; « et » entre elles. */
export function LignesDeCondition({ voc, lignes, changer, erreurs }: { voc: VocabulaireDeRegle; lignes: Ligne[]; changer: (l: Ligne[]) => void; erreurs?: boolean }) {
  const montrees = aMontrer(lignes, voc) as Ligne[];
  const champs = useMemo(() => champsOfferts(voc, 2), [voc]);
  const poser = (i: number, l: Ligne) => changer(montrees.map((x, j) => (j === i ? l : x)));
  return (
    <div role="group" aria-label="La condition, en phrase">
      <ol className="lignes-condition">{montrees.map((l, i) => {
        const options = champs.some((c) => c.valeur === l.champ) ? champs : [...champs, { valeur: l.champ, libelle: champDe(voc, voc.objet, l.champ).label }];
        return (
          <li key={i} className="ligne-condition">
            {i > 0 && <span className="et">et</span>}
            <ChampChoix labelCache label="Le champ" valeur={l.champ} options={options} changer={(champ) => poser(i, ligneDuChamp(voc, voc.objet, champ, l) as Ligne)} />
            <ChampChoix labelCache label="Comparaison" valeur={l.choix} options={choixDe(voc, voc.objet, l.champ) as Option[]} changer={(choix) => poser(i, surChoix(voc, voc.objet, { ...l, choix }) as Ligne)} />
            {l.n !== undefined && <Jours n={l.n} erreur={erreurs} changer={(n) => poser(i, { ...l, n })} />}
            {l.choix === 'entre' ? <><Valeur voc={voc} l={l} n={l.min} label="Valeur la plus petite" erreur={erreurs} changer={(min) => poser(i, { ...l, min })} /> et <Valeur voc={voc} l={l} n={l.max} label="Valeur la plus grande" erreur={erreurs} changer={(max) => poser(i, { ...l, max })} /></>
              : l.choix === 'parmi' || l.choix === 'nonparmi' ? <ChampEtiquettes labelCache label="Valeurs" valeurs={(l.b?.valeurs ?? []).map((x: Noeud) => x.valeur)} options={((natureDe({ v: 'champ', chemin: l.champ }, voc, voc.objet) as any).valeurs ?? []).map((v: any) => ({ valeur: v.code, libelle: v.label }))} vide="Aucune valeur" ajouter="Ajouter une valeur…" erreur={erreurs && !l.b?.valeurs.length ? 'Choisissez au moins une valeur.' : null} changer={(v) => poser(i, { ...l, b: { v: 'liste', valeurs: v.map((valeur) => ({ v: 'constante', valeur })) } })} />
                : !['vide', 'renseigne', 'prochains'].includes(l.choix) && !(ECARTS_EN_JOURS as Record<string, string>)[l.choix] ? <Valeur voc={voc} l={l} n={l.b} label="Valeur" erreur={erreurs} changer={(b) => poser(i, { ...l, b })} />
                  : l.b !== undefined && <ChampChoix labelCache label="Autre date" valeur={(valeursOffertes(voc, voc.objet, l) as any[]).find((x) => meme(x.n, l.b))?.cle ?? null} options={(valeursOffertes(voc, voc.objet, l) as any[]).map((x) => ({ valeur: x.cle, libelle: x.libelle }))} changer={(c) => poser(i, { ...l, b: (valeursOffertes(voc, voc.objet, l) as any[]).find((x) => x.cle === c)!.n })} />}
            {i > 0 && <BoutonIcone petit nom={`Retirer la ligne ${i + 1}`} icone="fermer" onPress={() => changer(montrees.filter((_, j) => j !== i))} />}
          </li>
        );
      })}</ol>
      {montrees.length < LIGNES_MAX && <Bouton petit variante="nu" icone="plus" onPress={() => changer([...montrees, ...premiereLigne(voc)])}>Ajouter « et »</Bouton>}
    </div>
  );
}

// ---- Résultat ----------------------------------------------------------------------------------------------------------

/** « Le bouton est montré pour 2 demandes sur 4 », calculé sur le jeu d'essai sans rien écrire. */
export function Resultat({ module, entite, voc, lignes, refuse, usage, oui }: { module: string; entite: string; voc: VocabulaireDeRegle; lignes: Ligne[]; refuse: boolean; usage: string; oui: string }) {
  const complete = phraseComplete(lignes);
  const arbre = JSON.stringify(complete ? arbreDeLaPhrase({ lignes, refuse }) : null);
  const [tard, setTard] = useState(arbre);
  useEffect(() => { const h = window.setTimeout(() => setTard(arbre), 200); return () => window.clearTimeout(h); }, [arbre]);
  const [persona, setPersona] = useState<string | null>(null);
  const { data: e, error } = useQuery({ queryKey: ['phrase-essai', module, entite, usage, persona, tard], enabled: tard !== 'null', queryFn: () => appeler<Essai>('POST', '/api/regles/essai', { module, entite, usage, persona, arbre: JSON.parse(tard) }), placeholderData: (avant) => avant, staleTime: 0 });
  const o = voc.objets[voc.objet]!;
  if (!complete) return <section className="resultat-condition" aria-live="polite"><p className="aide">Complétez la phrase : le résultat sur vos données d'essai s'affichera ici.</p></section>;
  if (error) return <section className="resultat-condition"><Alerte ton="attention" titre="Pas de résultat">{(error as Error).message}</Alerte></section>;
  if (!e) return <section className="resultat-condition" aria-live="polite"><p className="aide" role="status">Calcul sur vos données d'essai…</p></section>;
  if (!e.valide) return <section className="resultat-condition"><p className="aide">Pas de résultat pour l'instant : le modèle a une erreur ailleurs. <a href="#/anomalies">La voir</a></p></section>;
  const retenus = e.verdicts.filter((v) => v.verdict === !refuse);
  const total = e.verdicts.length;
  return (
    <section className="resultat-condition" aria-label="Sur vos données d'essai">
      {e.signaux.map((s) => <Alerte key={s.code} ton="attention" titre="À savoir">{s.texte}</Alerte>)}
      {e.selonLaPersonne && e.personas.length > 0 && <ChampChoix label="Vu par" valeur={persona ?? e.personas[0]!.id} options={e.personas.map((p) => ({ valeur: p.id, libelle: p.label }))} changer={setPersona} />}
      {!total ? <p className="aide">Aucune donnée d'essai pour « {o.label} ». <a href="#/modele/essai">En ajouter</a> montrera ce que donne la condition.</p> : <>
        <h3 aria-live="polite">{oui} pour {retenus.length} {(retenus.length > 1 ? o.pluriel : o.label).toLowerCase()} sur {total}</h3>
        <p className="aide">Calculé sur vos données d'essai, à chaque changement.</p>
        <ul>{e.verdicts.map((v) => { const vrai = retenus.includes(v); return <li key={v.id}><span className={vrai ? 'est-oui' : ''}>{vrai && <><Icone nom="coche" taille={16} /><span className="sr">Oui</span></>}</span><span>{v.titre}<small>{v.echec ?? v.detail}</small></span></li>; })}</ul>
      </>}
    </section>
  );
}

const DIT: Record<string, string> = { validation: 'La fiche est refusée', filter: 'La fiche est gardée', exige: 'Le champ est obligatoire', condition: 'La condition est vraie' };
/** Une phrase au milieu d'un formulaire, et ce qu'elle donne. Un contrôle dit ce qui est refusé ; sans usage, ce qui rend un champ obligatoire. */
export function PhraseLibre({ module, entite, usage = 'exige', lignes, erreurs, changer }: { module: string; entite: string; usage?: string; lignes: Ligne[] | null; erreurs: boolean; changer: (l: Ligne[]) => void }) {
  const { data: voc } = useVocabulaire(module, entite);
  useEffect(() => { if (voc && !lignes) changer(premiereLigne(voc)); }, [voc]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!voc || !lignes) return <p className="aide" role="status">Lecture des champs…</p>;
  const refuse = usage === 'validation';
  return (
    <div className="pile">
      {refuse && <p>Refuser la fiche si :</p>}
      <LignesDeCondition voc={voc} lignes={lignes} erreurs={erreurs} changer={changer} />
      <Resultat module={module} entite={entite} voc={voc} lignes={lignes} refuse={refuse} usage={usage === 'exige' ? 'condition' : usage} oui={DIT[usage] ?? DIT.condition!} />
    </div>
  );
}
