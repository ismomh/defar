// Ce que le bon de livraison dit des remplacements d'un approbateur absent (docs/conception-remplacements.md, section 7 ;
// docs/fabrication.md, « Bon de livraison ») : la section « Remplacements », dès qu'un circuit en admet, avec les
// circuits, qui peut remplacer, les rôles qui nomment à la place d'autrui et les scénarios où un remplaçant décide.
// Tout se déduit du modèle résolu et des scénarios ; rien n'est ajouté au bon d'un autre modèle.

const cellule = (t) => String(t ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const libelleEntite = (e, ref) => (typeof e?.label === 'object' ? e.label.singular : e?.label) ?? ref.split(':').pop();
const enTexte = (x) => (typeof x === 'string' ? x : x?.persona);

/** Entité de chaque enregistrement qu'un scénario désigne par son nom : jeu d'essai, données données, créations. */
function entitesNommees(essai, scenario) {
  const noms = new Map();
  for (const { entity, rows } of [...(essai.data ?? []), ...(scenario.given ?? [])]) for (const l of rows ?? []) if (l?._ref) noms.set(l._ref, entity);
  for (const e of scenario.steps ?? []) if (e.create && e.name) noms.set(e.name, e.create.includes(':') ? e.create : `${scenario.module}:${e.create}`);
  return noms;
}

/** Circuits (« workflow/circuit ») où un remplaçant, nommé plus tôt dans le scénario, prend une décision admise. */
function circuitsExerces(modele, essai, scenario) {
  const noms = entitesNommees(essai, scenario);
  const remplacants = new Set();
  const exerces = new Set();
  for (const e of scenario.steps ?? []) {
    if (e.expect?.refused) continue;
    if (e.replace) {
      if (e.replace.stop) remplacants.delete(enTexte(e.replace.by)); else remplacants.add(enTexte(e.replace.by));
      continue;
    }
    if (!e.transition || !remplacants.has(e.as)) continue;
    // Le remplaçant a pu décider en son nom : seule une attente qui nomme la personne remplacée fait foi.
    if (!JSON.stringify(e.expect?.history ?? null).includes('"onBehalfOf"')) continue;
    const entite = typeof e.on === 'string' ? noms.get(e.on) : e.on?.entity;
    for (const w of modele.workflows ?? []) {
      if (w.entity !== entite) continue;
      const circuit = (w.transitions ?? []).find((t) => t.id === e.transition)?.approval ?? Object.entries(w.approvals ?? {}).find(([, c]) => c.onReject === e.transition)?.[0];
      if (circuit) exerces.add(`${w.id}/${circuit}`);
    }
  }
  return exerces;
}

/** Section « Remplacements » et réserves : { section, reserves } (section null si aucun circuit n'en admet). */
export function decrireRemplacements({ modele, essai }) {
  const circuits = (modele.workflows ?? []).flatMap((w) => Object.entries(w.approvals ?? {}).filter(([, c]) => c.delegation).map(([nom, c]) => ({ w, nom, c })));
  if (!circuits.length) return { section: null, reserves: [] };
  const libelleRole = (r) => modele.moduleRoles?.[r]?.label ?? r;
  const parScenario = (essai?.scenarios ?? []).map((s) => [s, circuitsExerces(modele, essai, s)]);
  const section = {
    circuits: circuits.map(({ w, nom, c }) => ({
      circuit: `${w.id}/${nom}`,
      libelle: c.label ?? nom,
      entite: w.entity,
      libelleEntite: libelleEntite(modele.entities?.[w.entity], w.entity),
      role: c.delegation.role ? { role: c.delegation.role, libelle: libelleRole(c.delegation.role) } : null,
      scenarios: parScenario.filter(([, x]) => x.has(`${w.id}/${nom}`)).map(([s]) => s.label ?? s.id),
    })),
    gestionnaires: Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => r.replacements).map(([ref, r]) => ({ role: ref, libelle: r.label ?? ref, module: r.module })),
  };
  const reserves = section.circuits.filter((c) => !c.scenarios.length)
    .map((c) => `Remplacements : aucun scénario ne montre un remplaçant décider dans le circuit « ${c.libelle} » (${c.libelleEntite}) ; la famille de contrôles « remplacements » l'essaie sans connaître l'intention de l'analyste.`);
  return { section, reserves };
}

/** La section en Markdown. */
export function remplacementsEnMarkdown(section) {
  const l = ['## Remplacements', ''];
  l.push('Pendant une période déclarée, un remplaçant peut décider à la place d\'un approbateur absent, dans les circuits ci-dessous et eux seuls. Il ne reçoit aucun autre droit. L\'historique nomme qui a décidé et la personne remplacée. Il ne lève aucune règle du circuit : l\'auteur qui ne peut pas s\'approuver et les personnes écartées le restent.');
  l.push('');
  l.push('| Circuit | Objet | Qui peut remplacer | Scénarios où un remplaçant décide |');
  l.push('|---|---|---|---|');
  for (const c of section.circuits) l.push(`| ${cellule(c.libelle)} | ${cellule(c.libelleEntite)} | ${c.role ? `un porteur du rôle « ${cellule(c.role.libelle)} »` : 'tout utilisateur'} | ${c.scenarios.length ? c.scenarios.map(cellule).join(' ; ') : 'aucun'} |`);
  l.push('');
  l.push(section.gestionnaires.length
    ? `Chacun nomme son remplaçant ; nomment aussi à la place d'une personne absente : ${section.gestionnaires.map((g) => `${g.libelle} (\`${g.role}\`)`).join(', ')}.`
    : 'Chacun nomme son remplaçant ; aucun rôle ne peut le faire à la place d\'une personne absente : une absence imprévue attend son retour ou l\'escalade du circuit.');
  l.push('');
  return l;
}
