// Ce que le bon de livraison dit de la reprise de données (docs/conception-reprise.md, section 12, chantier 3 ;
// docs/fabrication.md, « Bon de livraison ») : la section « Reprise de données », dès qu'une reprise est déclarée,
// avec, pour chaque reprise, l'entité, la source, l'identité, onExisting, la correspondance en phrases, les valeurs
// fixes, les états écrits sans transition, l'ouverture des circuits, les rôles qui la lancent, les scénarios et les
// fichiers d'essai qui l'exercent ; ses réserves (reprise jouée par aucun scénario, chaque exemption, états écrits sans
// transition, correction par mise à jour, avertissement reprise-sans-droit), ses deux lignes fixes et sa ligne « Hors
// du champ ». Tout se déduit du modèle résolu, du jeu d'essai et des avertissements du validateur ; rien n'est ajouté
// au bon d'un modèle sans reprise. Pas d'approbation au bon (décision 13).

/** Lignes fixes de la section, dès qu'une reprise est déclarée. */
export const LIGNES_FIXES = [
  'Les enregistrements repris n\'émettent aucun événement : un minuteur ou un abonnement qui les attend les traitera à sa prochaine échéance, ou jamais.',
  'Les dates et auteurs de l\'ancien outil ne sont gardés que dans les attributs que la correspondance remplit ; l\'audit et l\'historique disent la reprise.',
];

/** Ligne « Hors du champ », dès qu'une reprise est déclarée (distincte de celle du chantier 8). */
export const HORS_CHAMP_REPRISE = 'Reprise de données depuis un ancien outil : seuls les fichiers d\'import d\'essai sont vérifiés, ni les fichiers réels, ni leur volume, ni leur qualité, ni leur encodage.';

/** Codes du validateur que la section reprend dans ses propres réserves (chaine.js ne les répète pas). */
export const AVERTISSEMENTS_REPRIS = ['reprise-sans-fichier-d-essai', 'reprise-sans-droit'];

const libelleDe = (x, ref) => {
  const l = x?.label;
  return (l && typeof l === 'object' ? l.singular : l) ?? ref.split(':').pop();
};
const libelleDuMembre = (e, nom) => e?.members?.[nom]?.label ?? nom;
const ENCODAGES = { 'utf-8': 'UTF-8', 'windows-1252': 'Windows-1252' };
const SEPARATEURS = { ';': '« ; »', ',': '« , »', '\t': 'tabulation' };
const ESPACES = { ' ': 'espace', ' ': 'espace insécable', ' ': 'espace fine insécable' };
const signe = (c) => ESPACES[c] ?? `« ${c} »`;
/** Format de date déclaré, à la française (DD/MM/YYYY → JJ/MM/AAAA). */
const formatDeDate = (f) => f.replace(/DD/g, 'JJ').replace(/YYYY/g, 'AAAA').replace(/HH/g, 'hh');

/** Libellé d'un code d'énumération (ou le code). */
function libelleDuCode(modele, m, code) {
  return modele.enums?.[m?.enum]?.values?.find((v) => v.code === code)?.label ?? code;
}

/** Phrase d'une colonne : « La colonne « X » donne « Membre », au format … ». */
function phraseDeColonne(modele, e, entete, c) {
  const m = e?.members?.[c.member];
  const formats = [];
  if (c.dateFormat) formats.push(`au format ${formatDeDate(c.dateFormat)}`);
  if (c.decimal || c.thousands) formats.push(`décimale ${signe(c.decimal ?? '.')}${c.thousands ? `, milliers ${signe(c.thousands)}` : ''}`);
  if (c.true || c.false) formats.push(`vrai pour ${(c.true ?? ['true']).map((x) => `« ${x} »`).join(', ')}, faux pour ${(c.false ?? ['false']).map((x) => `« ${x} »`).join(', ')}`);
  if (c.values) formats.push(`par la table ${Object.entries(c.values).map(([t, code]) => `« ${t} » → « ${libelleDuCode(modele, m, code)} »`).join(', ')}`);
  if (c.split) formats.push(`clés séparées par « ${c.split} »`);
  if (m?.kind === 'relation') formats.push(`par la clé d'un enregistrement « ${libelleDe(modele.entities?.[m.target], m.target)} »`);
  return `La colonne « ${entete} » donne « ${libelleDuMembre(e, c.member)} »${formats.length ? `, ${formats.join(', ')}` : ''}`;
}

function source(s) {
  if (s.format === 'csv') return `CSV ${ENCODAGES[s.encoding ?? 'utf-8']}, séparateur ${SEPARATEURS[s.separator ?? ';']}${s.headerRow > 1 ? `, en-tête en ligne ${s.headerRow}` : ''}`;
  return `xlsx, feuille « ${s.sheet} »${s.headerRow > 1 ? `, en-tête en rangée ${s.headerRow}` : ''}`;
}

/** Scénarios (identifiants) et fichiers d'essai (noms) qui jouent une reprise (étape import). */
function exercices(essai, id) {
  const scenarios = [];
  const fichiers = new Set();
  for (const s of essai?.scenarios ?? []) {
    const etapes = (s.steps ?? []).filter((x) => x.import !== undefined && (x.import.includes(':') ? x.import : `${s.module}:${x.import}`) === id);
    if (!etapes.length) continue;
    scenarios.push(s.id);
    for (const x of etapes) if (x.file?.name) fichiers.add(x.file.name);
  }
  return { scenarios, fichiers: [...fichiers] };
}

/**
 * Section « Reprise de données » : { section, reserves, horsChamp } ; null pour un modèle sans reprise.
 * avertissements : ceux du validateur (reprise-sans-droit y est relu, le validateur faisant seul foi).
 */
export function decrireReprise({ modele, essai, avertissements = [] }) {
  const ids = Object.keys(modele.imports ?? {});
  if (!ids.length) return null;
  const reserves = [];
  const reprises = ids.map((id) => {
    const r = modele.imports[id];
    const e = modele.entities?.[r.entity];
    const w = (modele.workflows ?? []).find((x) => x.entity === r.entity) ?? null;
    const nom = `« ${r.label} »`;
    const entite = libelleDe(e, r.entity);
    const correspondance = Object.entries(r.columns).map(([t, c]) => phraseDeColonne(modele, e, t, c));
    if (r.lines) {
      const enfant = modele.entities?.[r.lines.entity];
      correspondance.push(`La feuille « ${r.lines.sheet} » donne les lignes « ${libelleDuMembre(e, r.lines.relation)} », rattachées par la colonne « ${r.lines.parent} »`);
      for (const [t, c] of Object.entries(r.lines.columns)) correspondance.push(phraseDeColonne(modele, enfant, t, c));
    }
    const constantes = Object.entries(r.constants ?? {}).map(([n, v]) => `« ${libelleDuMembre(e, n)} » vaut « ${typeof v === 'string' ? libelleDuCode(modele, e?.members?.[n], v) : v} » pour toutes les lignes`);
    const etats = Object.entries(r.states ?? {}).map(([n, codes]) => ({ membre: libelleDuMembre(e, n), etats: codes.map((c) => libelleDuCode(modele, e?.members?.[n], c)) }));
    const circuits = r.openCircuits
      ? `Les circuits d'approbation d'un état d'attente repris s'ouvrent sans notification ; « ${libelleDuMembre(e, r.openCircuits.author)} » en est l'auteur, écarté des approbateurs.`
      : (w ? 'Aucun circuit d\'approbation ne s\'ouvre à la reprise.' : null);
    const roles = Object.entries(modele.moduleRoles ?? {}).filter(([, def]) => (def.imports ?? []).includes(id)).map(([ref, def]) => `${def.label ?? ref} (\`${ref}\`)`);
    const { scenarios, fichiers } = exercices(essai, id);
    const identite = (r.match ?? (e?.key ? [e.key] : [])).map((n) => `« ${libelleDuMembre(e, n)} »`).join(', ');

    if (!scenarios.length) reserves.push(`Reprise de données : la reprise ${nom} n'est jouée par aucun scénario ; sa correspondance n'est vérifiée sur aucun fichier d'import d'essai.`);
    for (const n of r.exempt?.notInPast ?? []) reserves.push(`Reprise de données : \`notInPast\` n'est pas contrôlé sur « ${libelleDuMembre(e, n)} » pendant la reprise ${nom}.`);
    for (const n of r.exempt?.rules ?? []) {
      const regle = modele.rules?.[`${r.module}:${n}`] ?? modele.rules?.[n];
      reserves.push(`Reprise de données : la règle « ${regle?.label ?? n} » (\`${n.split(':').pop()}\`) n'est pas appliquée pendant la reprise ${nom}.`);
    }
    if (etats.length) reserves.push(`Reprise de données, ${nom} : les états ${etats.flatMap((x) => x.etats).map((x) => `« ${x} »`).join(', ')} s'écrivent sans transition : aucune action, aucun événement, aucune notification.`);
    if (r.onExisting === 'update') reserves.push(`Reprise de données, ${nom} : avec la mise à jour, un fichier corrigé modifie les enregistrements que la reprise a écrits et que rien n'a touchés depuis, même clos : les états modifiables ne s'appliquent pas à cette correction.`);
    return {
      id, libelle: r.label, entite, ref: r.entity, source: source(r.source), identite, onExisting: r.onExisting ?? 'reject',
      correspondance, constantes, etats, circuits, roles, scenarios, fichiers,
    };
  });
  for (const a of avertissements.filter((x) => x.code === 'reprise-sans-droit')) {
    reserves.push(`Reprise de données (avertissement reprise-sans-droit) — ${a.fichier}${a.chemin ? ` ${a.chemin}` : ''} : ${a.message}`);
  }
  return { section: { reprises, lignesFixes: [...LIGNES_FIXES] }, reserves, horsChamp: [HORS_CHAMP_REPRISE] };
}

/** La section en Markdown. */
export function repriseEnMarkdown(section) {
  const l = ['## Reprise de données', ''];
  l.push('Chaque reprise est jouée par les scénarios à étape `import` (rangs 1 et 3) et par la famille de contrôles « reprise » (rang 4), sur les fichiers d\'import d\'essai seulement.');
  l.push('');
  for (const r of section.reprises) {
    l.push(`### ${r.libelle} (\`${r.id}\`)`, '');
    l.push(`- Entité : ${r.entite} (\`${r.ref}\`) ; source : ${r.source} ; identité : ${r.identite || 'aucune'} ; enregistrement existant : ${r.onExisting === 'update' ? 'mis à jour s\'il vient de cette reprise et que rien ne l\'a touché depuis' : 'refusé'}.`);
    for (const p of r.correspondance) l.push(`- ${p}.`);
    for (const p of r.constantes) l.push(`- Valeur fixe : ${p}.`);
    for (const x of r.etats) l.push(`- États écrits sans transition (« ${x.membre} ») : ${x.etats.map((y) => `« ${y} »`).join(', ')}.`);
    if (r.circuits) l.push(`- ${r.circuits}`);
    l.push(`- Lancée par : ${r.roles.join(', ') || 'aucun rôle'}.`);
    l.push(`- Scénarios : ${r.scenarios.map((s) => `\`${s}\``).join(', ') || 'aucun'} ; fichiers d'essai : ${r.fichiers.join(', ') || 'aucun'}.`);
    l.push('');
  }
  for (const ligne of section.lignesFixes) l.push(`- ${ligne}`);
  l.push('');
  return l;
}
