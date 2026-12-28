// Un texte (compte rendu, courriel, note) découpé en exigences : une phrase, une ligne ou une puce par exigence. Calcul
// pur, sans l'assistant : rien n'est réécrit, sauf la majuscule et la ponctuation finale. Une question devient une hypothèse à
// trancher. L'analyste relit tout avant que quoi que ce soit n'entre dans le besoin.
import { sansAccents } from '../atelier/base';

export interface Morceau { texte: string; sorte: 'exigence' | 'hypothese'; /** Titre sous lequel il était. */ titre: string | null; /** Déjà dit, ou trop court pour être une demande : décoché d'avance. */ doute: string | null }
/** Une saisie porte au plus ce nombre de phrases (SUITE_MAX de src/assistant/outils.js). */
export const MORCEAUX_MAX = 40;

export const PUCE = /^\s*(?:[-–—*•·▪◦●○■]+|\(?\d{1,2}(?:\.\d{1,2})*[.)]|\(?[a-z][.)])\s+/i;
const ABREVIATIONS = /(?:^|[\s('’])(?:M|MM|Mme|Mlle|Dr|art|cf|ex|p|no|n°|etc|env|max|min|réf|tél|vs|St)\.$/i;
const SUPPOSE = /^(?:à confirmer|à vérifier|à préciser|à valider|hypothèse|on suppose|nous supposons|je suppose|peut-être)\b\s*(?:que\s+)?[:,]?\s*/i;

/** Où finit chaque phrase d'une ligne : une ponctuation suivie d'une majuscule, jamais après une abréviation ni entre deux chiffres. Un point-virgule sépare aussi, sauf entre parenthèses. */
export function finsDePhrase(ligne: string): number[] {
  const l: number[] = [];
  let debut = 0;
  for (const m of ligne.matchAll(/([.!?…;]+)(\s+)(?=["«(]?\s*[\p{L}\d])/gu)) {
    const fin = m.index! + m[1]!.length;
    const avant = ligne.slice(debut, fin);
    if (m[1] === ';' ? avant.split('(').length > avant.split(')').length : ABREVIATIONS.test(avant) || !/^[\p{Lu}\d]/u.test(ligne.slice(fin).trimStart().replace(/^["«(]\s*/, ''))) continue;
    l.push(fin);
    debut = fin;
  }
  return [...l, ligne.length];
}
const phrasesDe = (ligne: string) => { const fins = finsDePhrase(ligne); return fins.map((f, i) => ligne.slice(fins[i - 1] ?? 0, f).trim()).filter(Boolean); };

/** Une ligne coupée par la largeur d'un courriel ou d'un PDF se recolle à la précédente. */
function lignesDe(texte: string): { texte: string; puce: boolean; titre: boolean }[] {
  const l: { texte: string; puce: boolean; titre: boolean; ouverte: boolean }[] = [];
  for (const brute of texte.split(/\r?\n|\r/)) {
    const nue = brute.replace(/\t/g, ' ').trim();
    if (!nue) { if (l.length) l.at(-1)!.ouverte = false; continue; }
    const diese = /^#{1,6}\s+/.test(nue);
    const puce = !diese && PUCE.test(nue);
    const t = nue.replace(/^#{1,6}\s+/, '').replace(PUCE, '').replace(/\*\*|__/g, '').trim();
    if (!t) continue;
    const avant = l.at(-1);
    if (!puce && !diese && avant?.ouverte && !avant.titre && /^[\p{Ll}(«"\d]/u.test(t) && !/[.!?…:;]$/.test(avant.texte)) { avant.texte += ` ${t}`; continue; }
    l.push({ texte: t, puce, titre: diese, ouverte: true });
  }
  return l;
}

export const estTitre = (l: { texte: string; puce: boolean; titre: boolean }) => l.titre || /:$/.test(l.texte) || (!l.puce && !/[.!?…;,]$/.test(l.texte) && l.texte.split(/\s+/).length <= 5 && !/\b(?:peut|peuvent|doit|doivent|est|sont|faut|veut|souhaite)\b/i.test(l.texte));
/** Majuscule au début, point à la fin. */
export const nette = (t: string) => { const x = t.replace(/\s+/g, ' ').replace(/\s*[;,]$/, '').trim(); return `${x.charAt(0).toUpperCase()}${x.slice(1)}`.replace(/([^.!?…»")])$/, '$1.'); };
const cle = (t: string) => sansAccents(t).replace(/[^a-z0-9]+/g, ' ').trim();

/** Les phrases du texte, dans son ordre. `connues` : ce que le besoin dit déjà. */
export function decouper(texte: string, connues: string[] = []): Morceau[] {
  const vues = new Set(connues.map(cle));
  const l: Morceau[] = [];
  let titre: string | null = null;
  for (const ligne of lignesDe(texte)) {
    if (estTitre(ligne)) { titre = ligne.texte.replace(/\s*:$/, ''); continue; }
    for (const phrase of phrasesDe(ligne.texte)) {
      const suppose = SUPPOSE.test(phrase) || /\?\s*$/.test(phrase);
      const t = nette(phrase.replace(SUPPOSE, ''));
      const c = cle(t);
      if (!c) continue;
      const doute = vues.has(c) ? 'déjà dit' : c.split(' ').length < 3 ? 'trop court pour une exigence' : null;
      vues.add(c);
      l.push({ texte: t, sorte: suppose ? 'hypothese' : 'exigence', titre, doute });
    }
  }
  return l;
}
