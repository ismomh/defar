// « Essayée sur le jeu d'essai » : ce que donne la règle, telle qu'elle est à l'écran, sur chaque enregistrement ; puis
// ce qui changerait la réponse. Rien n'est écrit.
import { useState } from 'react';
import { Alerte, Bouton, Segmente } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import type { ChampChange, Essai, Verdict } from './contexte';

const MOTS: Record<string, [string, string]> = { validation: ['Accepté', 'Refusé'], filter: ['Visible', 'Masqué'], condition: ['Vraie', 'Fausse'] };
export const motDuVerdict = (usage: string | null, v: { verdict: boolean | null; texte?: string; echec?: string }) => (v.echec !== undefined ? 'Ne se calcule pas' : v.verdict === null ? v.texte || 'vide' : (MOTS[usage ?? ''] ?? MOTS.condition!)[v.verdict ? 0 : 1]);
const ton = (v: { verdict: boolean | null; echec?: string }) => (v.echec !== undefined ? 'est-faux' : v.verdict === null ? 'est-valeur' : v.verdict ? 'est-vrai' : 'est-faux');

interface Props { essai: Essai | undefined; usage: string | null; complet: boolean; modifs: Record<string, any>; changer: (m: Record<string, any>) => void; choisir: (id: string) => void; persona: string | null; prendre: (id: string) => void; scenario?: { faire: () => void; empeche: string | null; occupe: boolean } }

export function VoletEssai({ essai, usage, complet, modifs, changer, choisir, persona, prendre, scenario }: Props) {
  const [filtre, setFiltre] = useState<'tous' | 'oui' | 'non'>('tous');
  if (!essai) return <p className="aide" role="status">{complet ? 'Essai en cours…' : 'L\'essai commencera à la première ligne complète.'}</p>;
  if (!essai.valide) return <Alerte ton="attention" titre="Aucun essai pour l'instant">Le modèle a des erreurs ailleurs. <a href="#/anomalies">Les voir</a></Alerte>;
  const booleen = essai.verdicts.some((v) => v.verdict !== null);
  const compte = (oui: boolean) => essai.verdicts.filter((v) => v.verdict === oui).length;
  const montres = essai.verdicts.filter((v) => filtre === 'tous' || v.verdict === (filtre === 'oui'));
  const [oui, non] = MOTS[usage ?? ''] ?? MOTS.condition!;
  const c = essai.choisi;
  const actuel = c && essai.verdicts.find((v) => v.id === c.id);
  return (
    <>
      {essai.selonLaPersonne && essai.personas.length > 0 && <ChampChoix label="La réponse dépend de qui regarde" valeur={persona ?? essai.personas[0]!.id} options={essai.personas.map((p) => ({ valeur: p.id, libelle: p.label }))} changer={(v) => prendre(v!)} />}
      {!essai.verdicts.length ? <p className="aide">Le jeu d'essai n'a aucun enregistrement de cet objet. <a href="#/modele/essai">En ajouter un</a> montrera ce que donne la règle.</p> : <>
        {booleen && essai.verdicts.length > 4 && <Segmente label="Montrer" valeur={filtre} changer={setFiltre} options={[{ valeur: 'tous', libelle: `Tous ${essai.verdicts.length}` }, { valeur: 'oui', libelle: `${oui} ${compte(true)}` }, { valeur: 'non', libelle: `${non} ${compte(false)}` }]} />}
        <ul className="verdicts" aria-label="Enregistrements du jeu d'essai">{montres.map((v: Verdict) => <li key={v.id}><button type="button" aria-pressed={v.id === c?.id} onClick={() => choisir(v.id)}><span>{v.titre}<small>{v.detail}</small></span><b className={ton(v)}>{motDuVerdict(usage, v)}</b></button></li>)}</ul>
      </>}
      {c && actuel && (
        <section className="et-si" aria-label="Et si…">
          <h3>Et si…</h3>
          <p className="aide">{c.si.length ? <>Changez une valeur de « {actuel.titre} » : la réponse suit, et rien n'est enregistré.</> : 'Ce que lit cette règle se calcule ou vient d\'autres enregistrements : pour un autre cas, choisissez-en un autre au-dessus.'}</p>
          <div className="et-si-champs">{c.si.map((x) => <Si key={`${c.id}:${x.nom}`} x={x} changer={(v) => changer({ ...modifs, [x.nom]: v })} />)}</div>
          {Object.keys(modifs).length > 0 && <Bouton petit variante="nu" icone="annuler" onPress={() => changer({})}>Reprendre les vraies valeurs</Bouton>}
          {c.bascules.length > 0 && <>
            <h4>La réponse change si</h4>
            <ul className="bascules">{c.bascules.map((b, i) => <li key={i}><button type="button" onClick={() => changer({ ...modifs, [b.champ]: b.brut })}>{b.label} {b.sens ?? 'est'} {b.valeur}<small>{motDuVerdict(usage, b)}</small></button></li>)}</ul>
          </>}
          {scenario && <Bouton petit icone="scenarios" empeche={scenario.empeche} isPending={scenario.occupe} onPress={scenario.faire}>En faire un scénario</Bouton>}
        </section>
      )}
    </>
  );
}

const TYPES: Record<string, string> = { date: 'date', datetime: 'datetime-local', time: 'time', integer: 'number', decimal: 'number', amount: 'number' };
function Si({ x, changer }: { x: ChampChange; changer: (v: any) => void }) {
  const [texte, setTexte] = useState<string | null>(null);
  const valeurs = x.type === 'boolean' ? [{ code: 'true', label: 'oui' }, { code: 'false', label: 'non' }] : x.valeurs;
  const nombre = TYPES[x.type] === 'number';
  const montree = x.type === 'datetime' ? String(x.valeur ?? '').slice(0, 16) : String(x.valeur ?? '');
  return (
    <label className={x.change ? 'est-change' : undefined}><span>{x.label}</span>
      {valeurs ? <select className="mot" value={String(x.valeur ?? '')} onChange={(e) => changer(e.target.value === '' ? null : x.type === 'boolean' ? e.target.value === 'true' : e.target.value)}><option value="">vide</option>{valeurs.map((v) => <option key={v.code} value={v.code}>{v.label}</option>)}</select>
        : <input className="mot" type={TYPES[x.type] ?? 'text'} step="any" value={texte ?? montree} onFocus={() => setTexte(montree)} onBlur={() => setTexte(null)} onChange={(e) => { setTexte(e.target.value); const v = e.target.value; changer(v === '' ? null : nombre ? Number(v) : v); }} />}
    </label>
  );
}
