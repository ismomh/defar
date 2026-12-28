// Scénarios : leur état en mots, le trajet d'un dossier sur son cycle de vie, les transitions qu'aucun scénario ne
// franchit, et le début d'un scénario qui y mène. Calcul pur.
import { nomTechnique } from '../../../../src/studio/etape-scenario.js';
import type { Element, Fiche } from '../api/types';
import type { LienSchema, NoeudSchema } from '../schema/types';
import { dessinDuCycle, liste, transitionsDe } from './cycles';
import { libre } from './noms';

export type EtatScenario = 'vert' | 'rouge' | 'périmé' | 'non joué';
export interface Scenario { module: string; fonctionnalite: string; nom: string; label: string; tenu?: boolean; etat: EtatScenario; etape?: number; franchit?: string[] }
export interface Transition { cle: string; module: string; fonctionnalite: string; cycle: string; cycleLabel: string; nom: string; label: string }
export interface Liste { empreinte: string; personnes: number; scenarios: Scenario[]; nonVerifiees: Transition[] }

export const ETATS: Record<EtatScenario, string> = { vert: 'Vert', rouge: 'Rouge', périmé: 'À jouer de nouveau', 'non joué': 'Non joué' };
export const TONS: Record<EtatScenario, 'ajoute' | 'retire' | 'modifie' | 'neutre'> = { vert: 'ajoute', rouge: 'retire', périmé: 'modifie', 'non joué': 'neutre' };
export const etatEnClair = (s: Pick<Scenario, 'etat' | 'etape'>) => `${ETATS[s.etat] ?? s.etat}${s.etat === 'rouge' && s.etape ? ` à l'étape ${s.etape}` : ''}`;
export const idDe = (e: Record<string, any>) => `${e.module}:${e.nom}`;
export const elementScenario = (s: Record<string, any>): Element => ({ sorte: 'scenario', module: s.module, fonctionnalite: s.fonctionnalite, nom: s.nom });
export const NON_VERIFIEE = 'non vérifiée';
export const cleTransition = (e: Element) => `${e.module}/${e.fonctionnalite}/${e.cycle}/${e.nom}`;
export const elementTransition = (t: Transition): Element => ({ sorte: 'transition', module: t.module, fonctionnalite: t.fonctionnalite, cycle: t.cycle, nom: t.nom });
/** Page où s'écrit un scénario ; `transition` : il commence par le trajet qui y mène ; `exigence` : il lui est relié en naissant. */
export const adresseNouveau = (module: string, fonctionnalite: string, transition?: { cycle?: string; nom?: string } | null, exigence?: string) => `#/modele/scenarios?nouveau=${encodeURIComponent(module)}/${encodeURIComponent(fonctionnalite)}${transition ? `&transition=${encodeURIComponent(`${transition.cycle}/${transition.nom}`)}` : ''}${exigence ? `&exigence=${encodeURIComponent(exigence)}` : ''}`;
/** Identifiant tiré du titre, libre dans le module. */
export const identifiant = (titre: string, module: string, tous: Pick<Scenario, 'module' | 'nom'>[] = []) => libre(nomTechnique(titre) ?? 'scenario', tous.filter((s) => s.module === module).map((s) => s.nom), '-');

// ---- Trajet du dossier ----------------------------------------------------------------------------------------------

/** Cycles que le scénario fait avancer, dans l'ordre de ses étapes. */
export function cyclesDuTrajet(d: Fiche): Element[] {
  const vus = new Map<string, Element>();
  for (const e of d.etapes ?? []) if (e.vise?.sorte === 'transition') { const c = { sorte: 'cycle', module: e.vise.module, fonctionnalite: e.vise.fonctionnalite, nom: e.vise.cycle }; vus.set(JSON.stringify(c), c); }
  return [...vus.values()];
}

/**
 * Le trajet du dossier sur son cycle : les transitions franchies, avec le numéro de leurs étapes ; un refus attendu et
 * l'étape rouge se disent en mots. `rouge` : numéro de l'étape en échec.
 */
export function trajet(d: Fiche, cycle: Fiche, rouge?: number | null): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const { noeuds, liens } = dessinDuCycle(cycle);
  const passages = new Map<string, { faites: number[]; refus: number[] }>();
  const ou = new Map<string, string>(); // enregistrement → état où il en est
  const dernier = new Map<string, string>(); // enregistrement et transition → trait déjà pris (décisions successives d'un circuit)
  (d.etapes ?? []).forEach((e: any, i: number) => {
    if (e.vise?.sorte !== 'transition' || e.vise.cycle !== cycle.nom || e.vise.fonctionnalite !== cycle.fonctionnalite || e.vise.module !== cycle.module) return;
    const etape = d.definition.steps[i];
    const dossier = JSON.stringify(etape.on ?? etape.name ?? i);
    const t = transitionsDe(cycle).find((x) => x.id === e.vise.nom);
    if (!t) return;
    const departs = liste(t.from);
    const ici = ou.get(dossier) ?? (etape.create ? cycle.definition.initial : undefined);
    const deja = dernier.get(`${dossier}|${t.id}`);
    const de = ici && departs.includes(ici) ? ici : deja ?? departs[0];
    const cle = `${t.id}|${de}`;
    const p = passages.get(cle) ?? { faites: [], refus: [] };
    passages.set(cle, p);
    if (etape.expect?.refused) { p.refus.push(i + 1); return; }
    p.faites.push(i + 1);
    dernier.set(`${dossier}|${t.id}`, de);
    ou.set(dossier, t.to);
  });
  const etapes = (mot: string, n: number[]) => `${mot}${n.length > 1 ? 's' : ''} ${n.join(', ')}`;
  return {
    noeuds: noeuds.map(({ alerte: _alerte, ...n }) => n),
    liens: liens.map((l) => {
      const p = passages.get(l.id);
      if (!p) return { ...l, libelle: undefined }; // seuls les traits du scénario portent leur nom
      const echec = rouge && (p.faites.includes(rouge) || p.refus.includes(rouge));
      const note = [p.faites.length && etapes('étape', p.faites), p.refus.length && etapes('refus étape', p.refus), echec && `rouge étape ${rouge}`].filter(Boolean).join(' · ');
      const dite = [p.faites.length && etapes('étape', p.faites), p.refus.length && `refus attendu, ${etapes('étape', p.refus)}`, echec && `rouge à l'étape ${rouge}`].filter(Boolean).join('. ');
      return { ...l, note, phrase: `${l.phrase}. ${dite.charAt(0).toUpperCase()}${dite.slice(1)}`, ...(echec ? { alerte: true } : p.faites.length ? { accent: true } : {}) };
    }),
  };
}

// ---- Scénario commencé ----------------------------------------------------------------------------------------------

/** Le plus court chemin de transitions, de l'état de départ jusqu'à celle qu'on veut vérifier, elle comprise ; null si seul le système y mène. */
export function cheminVers(cycle: Fiche, transition: string): any[] | null {
  const ts = transitionsDe(cycle).filter((t) => !t.system);
  const but = ts.find((t) => t.id === transition);
  if (!but) return null;
  const vus = new Map<string, any[]>([[cycle.definition.initial, []]]);
  const file = [cycle.definition.initial];
  while (file.length) {
    const etat = file.shift()!;
    if (liste(but.from).includes(etat)) return [...vus.get(etat)!, but];
    for (const t of ts) if (liste(t.from).includes(etat) && !vus.has(t.to)) { vus.set(t.to, [...vus.get(etat)!, t]); file.push(t.to); }
  }
  return null;
}
export interface Personne { valeur: string; libelle: string; roles?: string[] }
/** Qui peut faire une transition, quand une seule personne du jeu d'essai le peut ou que la précédente le peut ; sinon à choisir. */
export function quiPeut(personas: Personne[], t: any, avant?: string | null): string | null {
  if (t.approval) return null; // l'approbateur dépend du dossier
  const roles = liste(t.roles);
  const peuvent = personas.filter((p) => !roles.length || roles.some((r) => p.roles?.includes(r)));
  if (avant && peuvent.some((p) => p.valeur === avant)) return avant;
  return peuvent[0]?.valeur ?? null;
}
