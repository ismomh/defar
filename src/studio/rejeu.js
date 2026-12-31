// Rejeu des scénarios sur les choix faits dans la revue (maquette UX-C, docs/studio.md, « Revue sensible et
// scénarios ») : la proposition telle que l'analyste la compose, une ligne non tranchée comptant comme gardée. Dit ce qui
// ne passe plus, le choix qui en est la cause, et ce que démontrent les scénarios nouveaux. Rien n'est écrit, et rien de
// ceci ne va à l'assistant ni à la page exportée : les scénarios tenus à l'écart sont joués aussi.
import { appliquerOperations, ErreurEdition } from '../edition.js';
import { empreinteEspace } from '../assistant/propositions.js';
import { empreinteDossier, empreinteImplementations } from '../empreintes.js';
import { contexteDExecution } from './apercu.js';
import { jouerLesScenarios } from './besoin.js';
import { phrasesDuPassage, phrasesDuScenario } from './phrases-scenario.js';
import { validerEspace } from '../espace.js';
import { verificationPartagee } from './verification.js';

/** Choix essayés un à un pour trouver la cause d'un échec, et temps donné à cette recherche. */
const ESSAIS_MAX = 16;
const DUREE_MAX = 4000;
const GARDES = 6; // passages gardés

const sansNotes = ({ pourquoi, hypothese, ...op }) => op;

/**
 * Compose l'espace des lignes gardées, dans l'ordre. Une ligne qui ne s'applique pas sans une ligne écartée est écartée
 * avec elle : { espace, retenues, entraines: [{ indice, par: indice | null, message }] }.
 */
export function composer(espace, operations, indices) {
  const gardees = new Set(indices);
  const entraines = [];
  let courant = espace;
  let retenues = [];
  const appliquer = (depuis, i) => appliquerOperations(depuis, [sansNotes(operations[i])]).espace;
  for (const i of operations.keys()) {
    if (!gardees.has(i)) continue;
    try {
      courant = appliquer(courant, i);
      retenues.push(i);
    } catch (e) {
      if (!(e instanceof ErreurEdition)) throw e;
      const ecartees = [...operations.keys()].filter((j) => j < i && !retenues.includes(j));
      const par = ecartees.find((j) => {
        try {
          let x = espace;
          for (const k of [...retenues, j].sort((a, b) => a - b)) x = appliquer(x, k);
          appliquer(x, i);
          return true;
        } catch { return false; }
      }) ?? null;
      entraines.push({ indice: i, par, message: e.message });
    }
  }
  return { espace: courant, retenues, entraines };
}

const scenariosDe = (espace) => {
  const tous = new Map();
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/scenarios\.json$/.exec(f);
    for (const s of (m && doc?.scenarios) || []) tous.set(`${m[1]}:${s.id}`, { module: m[1], fonctionnalite: m[2], scenario: s });
  }
  return tous;
};

/** Premier écart d'un scénario en échec, en phrases : { etape, geste, attendu, obtenu }. */
function ecart(espace, { module, scenario }, resultat) {
  const i = resultat.etapes?.findIndex((e) => !e.ok) ?? -1;
  if (i < 0) return { etape: null, geste: null, attendu: null, obtenu: resultat.erreur ?? 'le scénario n\'a pas pu être joué' };
  const dit = phrasesDuScenario(espace, module, scenario).etapes[i];
  const passage = phrasesDuPassage(espace, module, scenario, resultat)[i];
  const k = passage?.attentes.findIndex((a) => a.ok === false) ?? -1;
  const commun = { etape: i + 1, geste: [dit?.qui, dit?.texte].filter(Boolean).join(' ') || null };
  if (k >= 0) return { ...commun, attendu: dit.attentes[k].phrase, obtenu: passage.attentes[k].obtenu };
  if (passage?.refus) return { ...commun, attendu: 'accepté', obtenu: ['refusé', [...new Set([passage.refus.message, ...passage.refus.details])].filter(Boolean).join(' ; ')].filter(Boolean).join(' : ') };
  return { ...commun, attendu: null, obtenu: (passage?.autres ?? resultat.etapes[i].erreurs ?? []).join(' ; ') };
}

export function creerRejeu({ catalogue } = {}) {
  const passages = new Map(); // empreinte de l'état → résultats de tous ses scénarios (promesse)
  const reponses = new Map();
  const garder = (table, cle, calcul) => {
    if (table.has(cle)) { const v = table.get(cle); table.delete(cle); table.set(cle, v); return v; }
    const v = calcul();
    table.set(cle, v);
    v.catch(() => table.delete(cle));
    while (table.size > GARDES) table.delete(table.keys().next().value);
    return v;
  };
  const cleDe = (espace) => JSON.stringify([empreinteEspace(espace), empreinteImplementations(espace.dossier), catalogue ? empreinteDossier(catalogue) : null]);
  const jouerTout = (espace) => garder(passages, cleDe(espace), () => jouerLesScenarios(espace, { detail: true }));

  async function calculer(espace, proposition, indices) {
    const { operations } = proposition;
    const { espace: compose, retenues, entraines } = composer(espace, operations, indices);
    const inverser = (j) => composer(espace, operations, retenues.includes(j) ? retenues.filter((x) => x !== j) : [...retenues, j].sort((a, b) => a - b));
    // Choix à essayer : les lignes écartées, puis les changements sensibles gardés, puis les autres.
    const sensibles = new Set(proposition.lignes.filter((l) => l.sensibles?.length).map((l) => l.indice));
    const rang = (j) => (!retenues.includes(j) ? 0 : sensibles.has(j) ? 1 : 2);
    const essais = [...operations.keys()].sort((a, b) => rang(a) - rang(b) || a - b).slice(0, ESSAIS_MAX);
    const fin = Date.now() + DUREE_MAX;

    const erreursDe = async (e) => (await verificationPartagee(e, catalogue)).anomalies.filter((a) => a.gravite === 'erreur');
    const erreurs = await erreursDe(compose);
    if (erreurs.length) {
      const deja = (await erreursDe(espace)).length > 0;
      let cause = null;
      // Le choix qui, inversé seul, lève le plus d'erreurs.
      let moins = erreurs.length;
      if (!deja) for (const j of essais) {
        if (!moins || Date.now() > fin) break;
        const n = (await validerEspace(inverser(j).espace)).anomalies.filter((a) => a.gravite === 'erreur').length;
        if (n < moins) { moins = n; cause = j; }
      }
      return { entraines, jouables: false, deja, cause: cause === null ? null : { indice: cause, gardee: retenues.includes(cause) }, erreurs: erreurs.slice(0, 5).map((a) => a.message) };
    }

    const r = await jouerTout(compose);
    const total = r.resultats.size;
    if (!total) return { entraines, jouables: true, total: 0, reussis: 0, rouges: [], deja: [], nouveaux: [], raison: r.erreurs?.[0] ?? null };
    const avant = await jouerTout(espace);
    const [tous, anciens] = [scenariosDe(compose), scenariosDe(espace)];
    const entree = (id) => { const x = tous.get(id); return { id, module: x.module, fonctionnalite: x.fonctionnalite, nom: x.scenario.id, label: x.scenario.label ?? x.scenario.id, ...(x.scenario.holdout ? { tenu: true } : {}) }; };
    const echecs = [...r.resultats].filter(([id, x]) => !x.ok && tous.has(id)).map(([id]) => id);
    const dejaRouge = (id) => anciens.has(id) && avant.resultats.get(id)?.ok === false;
    const rouges = echecs.filter((id) => !dejaRouge(id));

    // Cause de chaque échec : le premier choix qui, inversé seul, fait passer le scénario.
    const causes = new Map();
    for (const j of essais) {
      const reste = rouges.filter((id) => !causes.has(id));
      if (!reste.length || Date.now() > fin) break;
      const { espace: autre } = inverser(j);
      const presents = scenariosDe(autre);
      const ids = reste.filter((id) => presents.has(id));
      if (!ids.length) continue;
      const essai = await jouerLesScenarios(autre, { scenario: ids });
      for (const id of ids) if (essai.resultats.get(id)?.ok) causes.set(id, { indice: j, gardee: retenues.includes(j) });
    }

    return {
      entraines, jouables: true, total, reussis: total - echecs.length,
      rouges: rouges.map((id) => ({ ...entree(id), ...ecart(compose, tous.get(id), r.resultats.get(id)), cause: causes.get(id) ?? null })),
      deja: echecs.filter(dejaRouge).map(entree),
      nouveaux: [...tous.keys()].filter((id) => !anciens.has(id) && r.resultats.has(id)).map((id) => {
        const { module, scenario } = tous.get(id);
        const passage = phrasesDuPassage(compose, module, scenario, r.resultats.get(id));
        const echoue = passage.findIndex((e) => e && !e.ok);
        return { ...entree(id), ok: r.resultats.get(id).ok, ...(echoue >= 0 ? { etape: echoue + 1 } : {}),
          etapes: phrasesDuScenario(compose, module, scenario).etapes.map((e, i) => ({ texte: e.texte, joue: Boolean(passage[i]), attentes: e.attentes.map((a, k) => ({ phrase: a.phrase, ok: passage[i]?.attentes[k]?.ok ?? null, ...(passage[i]?.attentes[k]?.obtenu ? { obtenu: passage[i].attentes[k].obtenu } : {}) })) })) };
      }),
    };
  }

  /** Résultat du rejeu pour les lignes `indices` d'une proposition en attente. */
  const jouer = (espace, proposition, indices) => garder(reponses, JSON.stringify([cleDe(espace), proposition.id, proposition.version ?? null, indices]), () => calculer(espace, proposition, indices));

  return { jouer };
}

/**
 * Effet sur le jeu d'essai des changements de portée et de droits, ligne par ligne : combien d'enregistrements chaque
 * persona voit, avant et après cette ligne seule. { indice: [{ objet, personnes: [{ nom, avant, apres }] }] }. Une ligne
 * qui ne s'applique pas seule (elle réunit un rôle que crée une autre) se compare à la proposition entière sans elle.
 */
export async function effetsSurLeJeuDEssai(espace, proposition, { catalogue } = {}) {
  const effets = {};
  const visees = proposition.lignes.filter((l) => l.sensibles?.some((s) => ['portee', 'droit'].includes(s.nature)));
  if (!visees.length) return effets;
  const actuel = await contexteDExecution(espace, catalogue);
  if (!actuel.valide || !actuel.moteur) return effets;
  for (const l of visees) {
    const modules = [...new Set(l.sensibles.filter((s) => ['portee', 'droit'].includes(s.nature)).map((s) => s.ref?.module))];
    const { espace: seul, entraines } = composer(espace, proposition.operations, [l.indice]);
    let base = actuel;
    let apres = entraines.length ? null : await contexteDExecution(seul, catalogue);
    if (!apres?.valide) {
      const toutes = [...proposition.operations.keys()];
      base = await contexteDExecution(composer(espace, proposition.operations, toutes.filter((j) => j !== l.indice)).espace, catalogue);
      apres = await contexteDExecution(composer(espace, proposition.operations, toutes).espace, catalogue);
    }
    if (!base.valide || !base.moteur || !apres.valide || !apres.moteur) continue;
    // Rôle applicatif (sans module) : tous les modules du projet.
    const locaux = [...espace.fichiers.keys()].map((f) => /^modules\/([^/]+)\/domain\.json$/.exec(f)?.[1]).filter(Boolean);
    const objets = [];
    for (const m of modules.includes(undefined) ? locaux : modules) {
      for (const [e, def] of Object.entries(espace.fichiers.get(`modules/${m}/domain.json`)?.entities ?? {})) {
        const compter = (c, id) => c.lire(id, `/api/data/${m}/${e}`)?.total ?? 0;
        const personnes = Object.entries(base.essai.personas).map(([id, p]) => ({ nom: String(p.label ?? id).split(',')[0], avant: compter(base, id), apres: compter(apres, id) })).filter((x) => x.avant !== x.apres);
        if (personnes.length) objets.push({ objet: def.label?.plural ?? def.label?.singular ?? e, personnes });
      }
    }
    effets[l.indice] = objets;
  }
  return effets;
}
