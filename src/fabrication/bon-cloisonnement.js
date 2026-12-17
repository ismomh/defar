// Ce que le bon de livraison dit du cloisonnement par structure (docs/conception-cloisonnement.md, décisions 5
// et 12, sections 6, 10 et 13, étape 6 ; docs/fabrication.md, « Bon de livraison ») : la section
// « Cloisonnement par structure » (organisation, entités cloisonnées et leur chemin, rôles avec leur portée ou
// la structure à laquelle ils sont réservés, canaux vérifiés par la famille de contrôles « portee », capacités
// d'exécution requises), la réserve sur l'administration de l'organisation (une fonction de confiance,
// décision 5) et les lignes de « Hors du champ » (canaux restés ouverts de la section 6, hors champ de la
// section 13). Tout se déduit du modèle résolu ; rien n'est ajouté au bon d'un modèle sans organisation.

const NIVEAUX = { none: 0, read: 1, write: 2 };
const cellule = (texte) => String(texte ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const code = (x) => `\`${x}\``;

/** Portée écrite d'un rôle (scope du modèle résolu), en clair. */
export function porteeEnClair(scope) {
  if (scope === undefined || scope === null) return null;
  if (typeof scope === 'object') return `{ level: ${scope.level} }`;
  return scope;
}

/**
 * Le rôle de module écrit-il l'organisation (décision 5) : les structures (création, modification ou
 * suppression), ou le rattachement des personnes (attribut de rattachement en écriture, création ou
 * suppression d'une personne) ? Rend l'entité écrite, ou null.
 */
export function ecritLOrganisation(modele, role) {
  const o = modele.organization;
  const droits = modele.moduleRoles[role]?.entities ?? {};
  const s = droits[o.entity];
  if (s?.access === 'write' && (s.create || s.update || s.delete)) return o.entity;
  const p = droits[o.members.entity];
  if (p && (p.delete || (p.access === 'write' && NIVEAUX[p.attributes?.[o.members.structure] ?? p.access] === NIVEAUX.write && (p.create || p.update)))) return o.members.entity;
  return null;
}

/** Rôles applicatifs qui incluent un rôle de module. */
const rolesApplicatifs = (modele, role) => Object.entries(modele.roles ?? {}).filter(([, r]) => (r.includes ?? []).includes(role)).map(([nom]) => nom);

const CANAUX_FOR = 'rôles de la session réduits par for (fonctionnalités, API déclarées, hasRole, écrans, moduleRoles, paramètres, transitions)';
const CANAUX_DONNEES = [
  'listes, recherche, filtre et tri, comptés au plus près des lignes du jeu d\'essai dans la portée de chaque persona',
  'fiche hors de la portée refusée en 404, fiche dans la portée servie',
  'agrégats comptés sur la portée',
  'relations plusieurs-plusieurs : cibles hors portée absentes de la fiche et de /{id}/{relation}',
  'création et déplacement hors de la portée refusés en 403, défaut de la relation directe, set d\'une transition qui sortirait de la portée',
  'relation écrite vers une cible hors portée, par la modification et les validations à blanc : même réponse qu\'un identifiant inexistant',
  'chemins au-delà d\'une relation vers une entité cloisonnée (fields, filtre, tri, colonnes d\'agrégat, règle d\'un filtre du client)',
  'désignations par rôle (approbateurs, escalade, notify) réduites aux porteurs dont la portée couvre l\'enregistrement',
  'formes de portée : structure exclut la fille ; descendants voit la fille, pas la sœur ; { level } voit la cousine, pas l\'autre structure du niveau',
];
const CANAL_ORGANISATION = 'écriture de l\'organisation : ni son propre rattachement, ni la structure dont il dépend, ni une boucle';

/** Lignes « Hors du champ » du cloisonnement : canaux restés ouverts (section 6) et hors champ (section 13). */
const HORS_CHAMP_CLOISONNEMENT = [
  'Cloisonnement : le libellé (_display) d\'un lien vers un enregistrement hors de la portée reste servi, et les attributs calculés comptent aussi les enregistrements hors de la portée.',
  'Cloisonnement : l\'unicité se juge sur tous les enregistrements, et le refus 409 in-use d\'une suppression révèle qu\'un enregistrement hors de la portée désigne la cible.',
  'Cloisonnement : les parties à implémenter, les API custom et les règles de filtre toImplement appelées par un filtre du client ne sont pas tenues par la portée.',
  'Cloisonnement : les conditions d\'affichage (when) sont évaluées sur l\'enregistrement entier ; elles ne rendent que des booléens.',
  'Cloisonnement : un ancien approbateur garde la lecture de ce qu\'il a approuvé, et les noms de _audit et de _approval sont servis sans portée.',
  'Cloisonnement : une notification adressée par une expression ou une règle (comme un approbateur managerOf) est rendue avec les valeurs de l\'enregistrement, quelle que soit la portée de son destinataire.',
  'Cloisonnement : les pièces jointes (GET /api/files/{id}), le calendrier et l\'export suivent la fiche et la liste, sans contrôle dérivé propre ; une transition n\'est contrôlée sur une relation écrite que si elle l\'attend (requires).',
  'Cloisonnement : ni affectation explicite, ni rattachement multiple, ni second axe : une personne a une structure, un enregistrement une structure, le long d\'un seul chemin.',
  'Cloisonnement : les groupes du fournisseur d\'identité ne donnent ni rôle ni portée ; un paramètre applicatif a une valeur pour toute l\'application, pas une par structure.',
  'Cloisonnement : les personnes et les structures de l\'organisation ne sont pas cloisonnées ; elles se lisent selon les seuls droits.',
  'Cloisonnement : les données sensibles ne sont pas traitées à part ; la portée se calcule à chaque requête, sans table de fermeture.',
];

/**
 * Section « Cloisonnement par structure », réserves et lignes « Hors du champ ».
 * @returns {{ section: object|null, reserves: string[], horsChamp: string[] }}
 */
export function decrireCloisonnement({ modele }) {
  const o = modele?.organization;
  if (!o) return { section: null, reserves: [], horsChamp: [] };
  const entites = Object.entries(modele.entities)
    .filter(([, e]) => e.behaviors?.dataScope)
    .map(([ref, e]) => ({ entite: ref, chemin: e.behaviors.dataScope.join('.') }));
  const roles = Object.entries(modele.moduleRoles)
    .filter(([, r]) => r.scope !== undefined || r.for)
    .map(([nom, r]) => ({
      role: nom,
      label: r.label ?? null,
      portee: porteeEnClair(r.scope),
      reserveA: r.for ? { structure: r.for.structure, descendants: Boolean(r.for.includeDescendants) } : null,
    }));
  const canaux = [];
  if (roles.some((r) => r.reserveA)) canaux.push(CANAUX_FOR);
  if (entites.length) canaux.push(...CANAUX_DONNEES);
  canaux.push(CANAL_ORGANISATION);
  const ecrivains = Object.keys(modele.moduleRoles).map((r) => ({ role: r, entite: ecritLOrganisation(modele, r) })).filter((x) => x.entite);
  const section = {
    organisation: { entite: o.entity, parent: o.parent, niveau: o.level ?? null, personnes: o.members.entity, rattachement: o.members.structure },
    entites,
    roles,
    canaux,
    administrateurs: ecrivains.map((x) => x.role),
    capacites: (modele.capabilities ?? []).filter((c) => /^(organization|dataScope)\//.test(c)),
  };
  const reserves = [];
  if (ecrivains.length) {
    const qui = ecrivains.map(({ role, entite }) => {
      const applicatifs = rolesApplicatifs(modele, role);
      return `${role} (${entite === o.entity ? 'structures' : 'rattachement des personnes'}${applicatifs.length ? ` ; rôles ${applicatifs.join(', ')}` : ''})`;
    });
    reserves.push(`Administration de l'organisation : ${qui.join(', ')} ${ecrivains.length > 1 ? 'écrivent' : 'écrit'} l'organigramme ou le rattachement des personnes, donc la portée de chacun. C'est une fonction de confiance : la fabrique vérifie seulement que personne ne modifie son propre rattachement ni la structure dont il dépend, et qu'une boucle est refusée, pas l'usage qui en est fait.`);
  }
  return { section, reserves, horsChamp: [...HORS_CHAMP_CLOISONNEMENT] };
}

/** La section en Markdown. */
export function cloisonnementEnMarkdown(section) {
  const l = [];
  const o = section.organisation;
  l.push('## Cloisonnement par structure');
  l.push('');
  l.push(`Organisation : ${code(o.entite)} (parent ${code(o.parent)}${o.niveau ? `, niveau ${code(o.niveau)}` : ''}) ; personnes ${code(o.personnes)}, rattachées par ${code(o.rattachement)}. La portée d'un rôle se compose par un « et » avec son filtre et ne fait que restreindre ; un enregistrement sans structure n'est vu que d'une portée all.`);
  l.push('');
  if (section.entites.length) {
    l.push('| Entité cloisonnée | Chemin vers la structure |');
    l.push('|---|---|');
    for (const e of section.entites) l.push(`| ${code(e.entite)} | ${code(e.chemin)} |`);
  } else l.push('Aucune entité cloisonnée : seuls des rôles réservés à une structure.');
  l.push('');
  if (section.roles.length) {
    l.push('| Rôle | Portée | Réservé à |');
    l.push('|---|---|---|');
    for (const r of section.roles) {
      const reserve = r.reserveA ? `${code(r.reserveA.structure)}${r.reserveA.descendants ? ' et ses descendants' : ' même'}` : '—';
      l.push(`| ${r.label ? `**${cellule(r.label)}** ` : ''}(${code(r.role)}) | ${r.portee ? code(r.portee) : '—'} | ${reserve} |`);
    }
    l.push('');
  }
  l.push(`Vérifié par la famille de contrôles « portee », dont les attendus se calculent sur le jeu d'essai et les vecteurs de portée :`);
  l.push('');
  for (const c of section.canaux) l.push(`- ${c}.`);
  l.push('');
  if (section.capacites.length) {
    l.push(`Capacités d'exécution requises : ${section.capacites.map(code).join(', ')}.`);
    l.push('');
  }
  return l;
}
