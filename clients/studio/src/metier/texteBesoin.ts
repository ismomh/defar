// Le texte du besoin en face de ses exigences, et les exigences face aux fonctionnalités. Le lien entre une phrase et une
// exigence n'est pas dans le modèle : il se calcule sur les mots, à chaque lecture, et ne sert qu'à relire. Calcul pur.
import { memeMot, motsDe } from '../../../../src/studio/mots.js';
import type { Exigence } from './besoin';
import { estTitre, finsDePhrase, PUCE } from './decoupe';

/** Un bout du texte, tel qu'il est écrit : une phrase (son rang), ou ce qui n'en est pas une (titre, puce, espace). */
export interface Morceau { texte: string; phrase: number | null }

/** Le texte découpé sans rien perdre : mis bout à bout, les morceaux le redonnent. */
export function morceauxDuTexte(texte: string): Morceau[] {
  const l: Morceau[] = [];
  let n = 0;
  const poser = (t: string, phrase = false) => { if (t) l.push({ texte: t, phrase: phrase ? n++ : null }); };
  for (const ligne of texte.split(/(\r?\n)/)) {
    const nue = ligne.trim();
    const titre = /^#{1,6}\s/.test(nue);
    const puce = titre ? '' : (PUCE.exec(ligne)?.[0] ?? '');
    if (!nue || estTitre({ texte: nue, puce: Boolean(puce), titre })) { poser(ligne); continue; }
    poser(puce);
    const reste = ligne.slice(puce.length);
    let debut = 0;
    for (const fin of finsDePhrase(reste)) {
      const [, blanc, dit, apres] = /^(\s*)(.*?)(\s*)$/s.exec(reste.slice(debut, fin))!;
      poser(blanc!);
      poser(dit!, motsDe(dit!).length > 0);
      poser(apres!);
      debut = fin;
    }
  }
  return l;
}

/** Part des mots d'une exigence qu'une phrase doit dire pour la porter, et marge sous sa meilleure phrase. */
const ASSEZ = 0.6;
const PROCHE = 0.85;

/**
 * Pour chaque phrase, les numéros des exigences qui la reprennent. Une exigence va à la phrase qui dit le plus de ses mots ;
 * un mot que presque toutes disent (« demande ») compte peu. Une phrase restée seule garde celles qui lui ressemblent
 * assez : on ne signale comme oublié que ce que rien ne reprend.
 */
export function exigencesParPhrase(phrases: string[], exigences: Pick<Exigence, 'id' | 'texte'>[]): string[][] {
  const dites = phrases.map(motsDe);
  const mots = new Map(exigences.map((e) => [e.id, motsDe(e.texte)]));
  const frequence = new Map<string, number>();
  for (const l of mots.values()) for (const m of l) frequence.set(m, (frequence.get(m) ?? 0) + 1);
  const poids = (m: string) => 1 / Math.sqrt(frequence.get(m) ?? 1);
  const notes = exigences.map((e) => {
    const l = mots.get(e.id)!;
    const total = l.reduce((n, m) => n + poids(m), 0);
    return dites.map((d) => { const communs = l.filter((m) => d.some((x: string) => memeMot(m, x))); return total && communs.length >= Math.min(2, l.length) ? communs.reduce((n, m) => n + poids(m), 0) / total : 0; });
  });
  const meilleure = notes.map((l) => Math.max(0, ...l));
  return phrases.map((_, p) => {
    const surs = exigences.filter((_e, i) => notes[i]![p]! >= ASSEZ && notes[i]![p]! >= PROCHE * meilleure[i]!);
    return (surs.length ? surs : exigences.filter((_e, i) => notes[i]![p]! >= ASSEZ)).map((e) => e.id);
  });
}

export type EtatPhrase = 'oubliee' | 'a-revoir' | 'non-jouee' | 'tenue';
export function etatDePhrase(reprises: Pick<Exigence, 'verdict'>[]): EtatPhrase {
  if (!reprises.length) return 'oubliee';
  if (reprises.some((e) => e.verdict === 'en échec' || e.verdict === 'non couverte')) return 'a-revoir';
  return reprises.some((e) => e.verdict === 'non jouée') ? 'non-jouee' : 'tenue';
}

// ---- Matrice ---------------------------------------------------------------------------------------------------------
export interface Colonne { cle: string; module: string; nom: string; label: string }
export interface Case { scenarios: number; rouges: number; joues: number; /** Au moins un élément de cette fonctionnalité réalise l'exigence. */ fait: boolean }

/** Ce qu'une exigence a dans chaque fonctionnalité, et ce qui la réalise hors de toute fonctionnalité (objets, rôles, paramètres). */
export function ligneDeMatrice(e: Exigence): { cases: Map<string, Case>; communs: number } {
  const cases = new Map<string, Case>();
  const pour = (cle: string) => { if (!cases.has(cle)) cases.set(cle, { scenarios: 0, rouges: 0, joues: 0, fait: false }); return cases.get(cle)!; };
  let communs = 0;
  for (const { element: x } of e.elements) {
    const f = x?.sorte === 'fonctionnalite' ? x.nom : x?.fonctionnalite;
    if (x && f) pour(`${x.module}/${f}`).fait = true; else communs += 1;
  }
  for (const s of e.scenarios) {
    if (!s.existe || !s.fonctionnalite) continue;
    const c = pour(`${s.id.split(':')[0]}/${s.fonctionnalite}`);
    c.scenarios += 1;
    if (s.ok !== null) c.joues += 1;
    if (s.ok === false) c.rouges += 1;
  }
  return { cases, communs };
}
export function motDeCase(c: Case | undefined): { mot: string; etat: 'rien' | 'fait' | 'rouge' | 'vert' | 'neutre' } {
  const s = (n: number) => (n > 1 ? 's' : '');
  if (!c) return { mot: '', etat: 'rien' };
  if (!c.scenarios) return { mot: 'Fait, sans preuve', etat: 'fait' };
  if (c.rouges) return { mot: `${c.rouges} rouge${s(c.rouges)} sur ${c.scenarios}`, etat: 'rouge' };
  return c.joues === c.scenarios ? { mot: `${c.scenarios} vert${s(c.scenarios)}`, etat: 'vert' } : { mot: `${c.scenarios} scénario${s(c.scenarios)}`, etat: 'neutre' };
}
