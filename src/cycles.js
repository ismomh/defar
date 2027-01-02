// Renommage d'une transition, d'un circuit d'approbation ou d'une étape nommée dans tout l'espace
// (docs/conception-mise-a-jour.md, M5). Ces noms ne sont uniques que dans leur entité (« valider » existe dans presque
// tous les cycles de vie) : chaque citation est donc rapportée à l'entité dont elle parle, comme le fait le moteur.
//
// Le type d'élément workflow est câblé dans le noyau (docs/conception-primitives.md, section 17) ; ce module aussi.
//
// Une citation dont l'entité ne se déduit pas n'est jamais réécrite au jugé : le lieu est rendu dans `incertains`, et
// l'opération renommer refuse (reference-incertaine).
import { lire, renommerCle } from './pointeurs.js';
import { correspondances, entitesDesEtapes, fichesDeLEtape, outilsDesReferences, resoudre, sorteDeFichier } from './references.js';

/** Un cycle de vie porte-t-il `reste` : rien de plus, [« transitions », id] ou [« approvals », circuit] ? */
export function cycleContient(w, reste) {
  if (!reste.length) return true;
  if (reste.length !== 2) return false;
  return reste[0] === 'transitions' ? (w.transitions ?? []).some((t) => t?.id === reste[1]) : reste[0] === 'approvals' && Object.hasOwn(w.approvals ?? {}, reste[1]);
}

/** Cycles de vie d'une entité d'un module : [{ fichier, fonctionnalite, document }]. */
export function cyclesDeLEntite(espace, module, entite) {
  return [...espace.fichiers].filter(([f, doc]) => sorteDeFichier(f).sorte === 'element' && doc?.type === 'workflow' && typeof doc.entity === 'string')
    .map(([fichier, document]) => ({ fichier, module: sorteDeFichier(fichier).module, fonctionnalite: fichier.split('/')[3], document }))
    .filter((c) => { const e = resoudre(c.document.entity, c.module); return e.module === module && e.nom === entite; });
}

const porte = {
  transition: (doc, { ancien }) => (doc.transitions ?? []).some((t) => t.id === ancien),
  circuit: (doc, { ancien }) => Object.hasOwn(doc.approvals ?? {}, ancien),
  etape: (doc, { circuit, ancien }) => (doc.approvals?.[circuit]?.steps ?? []).some((s) => s.name === ancien),
};

/** Le cycle de vie de l'entité porte-t-il déjà ce nom ? (`nom` à la place de l'ancien) */
export const cyclesQuiPortent = (espace, cible, nom = cible.ancien) => cyclesDeLEntite(espace, cible.module, cible.entite)
  .filter((c) => porte[cible.genre](c.document, { ...cible, ancien: nom }));

/**
 * @param {object} espace modifié en place, sauf s'il y a des incertains
 * @param {{ genre: 'transition'|'circuit'|'etape', module, entite, circuit?, ancien, nouveau }} cible
 * @returns {{ modifications: { fichier, chemin, avant, apres }[], incertains: { fichier, chemin }[] }}
 */
export function renommerDansLesCycles(espace, cible) {
  const { genre, module, entite, circuit, ancien, nouveau } = cible;
  const { entiteDuComposant } = outilsDesReferences(espace);
  const cycles = cyclesQuiPortent(espace, cible);
  const visee = (e) => Boolean(e) && e.module === module && e.nom === entite;
  const modifications = [];
  const incertains = [];
  const noter = (fichier, chemin, { avant = ancien, apres = nouveau, cle = false } = {}) => modifications.push({ fichier, chemin, avant, apres, cle });
  const siNom = (fichier, v, chemin) => { if (v === ancien) noter(fichier, chemin); };

  // Le cycle de vie lui-même.
  for (const { fichier, document } of cycles) {
    (document.transitions ?? []).forEach((t, i) => {
      if (genre === 'transition') siNom(fichier, t.id, ['transitions', String(i), 'id']);
      if (genre === 'circuit') siNom(fichier, t.approval, ['transitions', String(i), 'approval']);
    });
    for (const [nom, c] of Object.entries(document.approvals ?? {})) {
      if (genre === 'transition') siNom(fichier, c.onReject, ['approvals', nom, 'onReject']);
      if (genre === 'circuit' && nom === ancien) noter(fichier, ['approvals', nom], { cle: true });
      if (genre === 'etape' && nom === circuit) (c.steps ?? []).forEach((s, i) => siNom(fichier, s.name, ['approvals', nom, 'steps', String(i), 'name']));
    }
  }

  // Un bouton agit sur l'entité de son composant ; à défaut, sur celle du seul cycle du module qui porte sa transition
  // (même recherche que l'index « où est utilisé », src/utilisations.js).
  const duBouton = (document, c, fichier, m) => {
    const cyclesDuModule = [...espace.fichiers].filter(([f, d]) => d?.type === 'workflow' && sorteDeFichier(f).module === m && porte.transition(d, cible))
      .map(([f, d]) => ({ fonctionnalite: f.split('/')[3], entite: resoudre(d.entity, m) }));
    const e = entiteDuComposant(document, c, m);
    const memeEntite = cyclesDuModule.find((w) => e && w.entite.module === e.module && w.entite.nom === e.nom);
    if (memeEntite) return memeEntite.entite;
    const ici = cyclesDuModule.filter((w) => w.fonctionnalite === fichier.split('/')[3]);
    if (ici.length === 1) return ici[0].entite;
    return cyclesDuModule.length === 1 ? cyclesDuModule[0].entite : null;
  };
  const evenement = (ref, m) => {
    const { module: mod, nom } = resoudre(ref ?? '', m);
    const e = espace.fichiers.get(`modules/${mod}/events.json`)?.events?.[nom]?.entity;
    return e ? resoudre(e, mod) : null;
  };

  const PAR_SORTE = {
    screen(doc, m, f) {
      if (genre !== 'transition') return;
      for (const c of correspondances(doc, '/content/**/transition')) {
        if (c.valeur !== ancien) continue;
        const e = duBouton(doc, c, f, m);
        if (!e) incertains.push({ fichier: f, chemin: c.chemin });
        else if (visee(e)) noter(f, c.chemin);
      }
    },
    // Le besoin cite un cycle par « module:features.<fonctionnalité>.<cycle>.transitions.<id> » (ou « .approvals. »).
    requirements(doc, _m, f) {
      const suite = { transition: 'transitions', circuit: 'approvals' }[genre];
      if (!suite) return;
      const prefixes = cycles.map((c) => { const [, mod, , fct, fichier] = c.fichier.split('/'); return `${mod}:features.${fct}.${fichier.replace(/\.json$/, '')}.${suite}.`; });
      for (const l of ['requirements', 'assumptions']) (doc[l] ?? []).forEach((e, i) => (e.realizedBy ?? []).forEach((r, j) => { const p = prefixes.find((x) => r === `${x}${ancien}`); if (p) noter(f, [l, String(i), 'realizedBy', String(j)], { avant: r, apres: `${p}${nouveau}` }); }));
    },
    feature(doc, m, f) {
      if (genre === 'transition') (doc.api ?? []).forEach((a, i) => { if (a.entity && visee(resoudre(a.entity, m))) siNom(f, a.transition, ['api', String(i), 'transition']); });
    },
    subscriptions(doc, m, f) {
      if (genre === 'transition') (doc.subscriptions ?? []).forEach((s, i) => { if (s.reaction?.transition === ancien && visee(evenement(s.event, m))) noter(f, ['subscriptions', String(i), 'reaction', 'transition']); });
    },
    actions(doc, m, f) {
      if (genre !== 'transition') return;
      for (const [nom, a] of Object.entries(doc.actions ?? {})) {
        (a.steps ?? []).forEach((etape, i) => {
          const ici = ['actions', nom, 'steps', String(i), 'advance', 'transition'];
          if (etape.advance?.transition === ancien && visee(fichesDeLEtape(doc, { chemin: ici }, m).etape)) noter(f, ici);
        });
      }
    },
    documents(doc, m, f) {
      for (const [d, def] of Object.entries(doc.documents ?? {})) {
        if (!visee(resoudre(def.entity, m))) continue;
        for (const [champ, s] of Object.entries(def.fields ?? {})) {
          const chemin = ['documents', d, 'fields', champ];
          if (genre === 'transition') siNom(f, s.transition, [...chemin, 'transition']);
          else if (typeof s.step === 'string') {
            const [c, etape] = s.step.split('.');
            if (genre === 'circuit' && c === ancien) noter(f, [...chemin, 'step'], { avant: s.step, apres: `${nouveau}.${etape}` });
            if (genre === 'etape' && c === circuit && etape === ancien) noter(f, [...chemin, 'step'], { avant: s.step, apres: `${c}.${nouveau}` });
          }
        }
      }
    },
    scenarios(doc, m, f) {
      (doc.scenarios ?? []).forEach((s, i) => {
        const entites = entitesDesEtapes(espace, s, m);
        (s.steps ?? []).forEach((etape, j) => {
          if (!visee(entites[j])) return;
          const ici = ['scenarios', String(i), 'steps', String(j)];
          if (genre === 'transition') {
            siNom(f, etape.transition, [...ici, 'transition']);
            for (const cle of ['can', 'cannot']) (etape.expect?.[cle] ?? []).forEach((v, k) => siNom(f, v, [...ici, 'expect', cle, String(k)]));
          }
          if (genre === 'transition') {
            const modifications = etape.expect?.changes;
            const [lues, ou] = Array.isArray(modifications) ? [modifications, [...ici, 'expect', 'changes']] : [modifications?.last ?? [], [...ici, 'expect', 'changes', 'last']];
            lues.forEach((c, k) => { if (c.entity === undefined) siNom(f, c.transition, [...ou, String(k), 'transition']); });
          }
          const historique = etape.expect?.history;
          const [entrees, chemin] = Array.isArray(historique) ? [historique, [...ici, 'expect', 'history']] : [historique?.last ?? [], [...ici, 'expect', 'history', 'last']];
          entrees.forEach((h, k) => {
            const place = [...chemin, String(k)];
            if (genre === 'transition') { siNom(f, h.transition, [...place, 'transition']); siNom(f, h.closedBy, [...place, 'closedBy']); }
            if (genre === 'circuit') siNom(f, h.circuit, [...place, 'circuit']);
            if (genre === 'etape' && h.step === ancien) {
              // Une entrée peut taire son circuit : le nom ne suffit que si un seul circuit de l'entité le porte.
              const circuits = h.circuit ? [h.circuit] : cyclesDeLEntite(espace, module, entite).flatMap((c) => Object.entries(c.document.approvals ?? {})).filter(([, c]) => c.steps?.some((x) => x.name === ancien)).map(([nom]) => nom);
              if (circuits.length > 1) incertains.push({ fichier: f, chemin: [...place, 'step'] });
              else if (circuits[0] === circuit) noter(f, [...place, 'step']);
            }
          });
        });
      });
    },
  };
  for (const [f, doc] of espace.fichiers) {
    const { sorte, module: m } = sorteDeFichier(f);
    PAR_SORTE[sorte]?.(doc, m, f);
  }

  if (!incertains.length) {
    for (const x of modifications.filter((y) => !y.cle)) {
      const parent = lire(espace.fichiers.get(x.fichier), x.chemin.slice(0, -1));
      parent[Array.isArray(parent) ? Number(x.chemin.at(-1)) : x.chemin.at(-1)] = x.apres;
    }
    for (const x of modifications.filter((y) => y.cle)) renommerCle(lire(espace.fichiers.get(x.fichier), x.chemin.slice(0, -1)), ancien, nouveau);
  }
  return { modifications: modifications.map(({ cle, ...x }) => x), incertains };
}
