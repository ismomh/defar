// Ce que le bon de livraison dit de la reprise de données (docs/conception-reprise.md, sections 0 et 12 ;
// docs/fabrication.md, « Bon de livraison ») : la section « Reprise de données », dès qu'une reprise est déclarée.
// Pour chacune : l'entité, la source, l'identité et ce que devient un enregistrement existant, la correspondance en
// phrases et les valeurs fixes, les états écrits sans transition, l'ouverture des circuits, les rôles qui la lancent,
// les scénarios et fichiers d'import d'essai qui l'exercent.
//
// Réserves : reprise jouée par aucun scénario ; chaque exemption ; une par reprise qui écrit un état ; une par reprise
// à onExisting « update » ; unscoped ; correctClosed (avec son motif). L'avertissement reprise-sans-droit est déjà une
// réserve « Avertissement du validateur » : il n'est pas répété ici. Lignes fixes et ligne « hors du champ » dès
// qu'une reprise est déclarée. Le bon distingue la conformité de la déclaration, la vérification sur des fichiers
// fictifs et la validation d'exploitation du fichier réel (décision 13) : il ne dit jamais « fichier réel vérifié ».
import { fichiersDEssaiParReprise } from './controles/reprise.js';
import {
  lexiqueDuModele, phraseDeLaSource, phraseDeColonne, phraseDeValeurFixe, phraseDesEtats, phraseDeLIdentite,
  phraseDeLExistant, phraseDesCircuits, phrasesDesExemptions,
} from '../phrases-reprises.js';

/** Lignes fixes dès qu'une reprise est déclarée (section 12). */
export const LIGNES_REPRISE = [
  'Les enregistrements repris n\'émettent aucun événement : un minuteur ou un abonnement qui les attend les traitera à sa prochaine échéance, ou jamais.',
  'Les dates et auteurs de l\'ancien outil ne sont gardés que dans les attributs que la correspondance remplit ; l\'audit et l\'historique disent la reprise.',
  'Seuls des fichiers d\'import d\'essai, fictifs, ont été contrôlés : la validation du fichier réel est un acte d\'exploitation, fait par l\'opérateur au contrôle à blanc, avant de confirmer l\'application.',
];

/** Ligne « hors du champ » dès qu'une reprise est déclarée (section 12). */
export const HORS_CHAMP_REPRISE = 'Reprise de données depuis un ancien outil : seuls les fichiers d\'import d\'essai sont vérifiés, ni les fichiers réels, ni leur volume, ni leur qualité, ni leur encodage.';

/** Section « Reprise de données » : { section, reserves, horsChamp } (section null sans reprise). */
export function decrireReprise({ modele, essai }) {
  const refs = Object.keys(modele.imports ?? {});
  if (!refs.length) return { section: null, reserves: [], horsChamp: [] };
  const fichiers = fichiersDEssaiParReprise(modele, essai ?? {});
  const libelleRegle = (r) => modele.rules?.[r]?.label ?? r;
  const reserves = [];
  const reprises = refs.map((ref) => {
    const r = modele.imports[ref];
    const lx = lexiqueDuModele(modele, r.entity);
    const scenarios = (essai?.scenarios ?? []).filter((s) => (s.steps ?? []).some((e) => e.import && (e.import.includes(':') ? e.import : `${s.module}:${e.import}`) === ref));
    const roles = Object.entries(modele.moduleRoles ?? {}).filter(([, d]) => (d.imports ?? []).includes(ref)).map(([k, d]) => d.label ?? k);
    const exemptions = phrasesDesExemptions(lx, r.exempt, libelleRegle);
    const etats = Object.entries(r.states ?? {}).map(([n, e]) => phraseDesEtats(lx, n, e));
    const nom = `Reprise « ${r.label} » (${ref})`;
    if (!scenarios.length) reserves.push(`${nom} : jouée par aucun scénario ; ni son contrôle ni son application ne sont vérifiés.`);
    for (const x of exemptions) reserves.push(`${nom} : ${x}`);
    if (etats.length) reserves.push(`${nom} : les états ${Object.entries(r.states).flatMap(([n, e]) => e.map((c) => lx.valeur(n, c) ?? c)).join(', ')} s'écrivent sans transition : aucune action, aucun événement, aucune notification.`);
    if (r.onExisting === 'update') reserves.push(`${nom} : avec la mise à jour, un fichier corrigé modifie les enregistrements que la reprise a écrits et que rien n'a touchés depuis${r.correctClosed ? '' : ' ; les états clos restent protégés'}.`);
    if (r.correctClosed) reserves.push(`${nom} : correction historique exceptionnelle (correctClosed) : les états modifiables ne s'appliquent pas aux enregistrements écrits par cette reprise et intouchés depuis, même clos. Motif déclaré : ${r.correctClosed.reason}`);
    if (r.unscoped) reserves.push(`${nom} : une ligne sans structure est admise (unscoped) : l'enregistrement repris n'est dans la portée restreinte d'aucun rôle.`);
    return {
      reprise: ref,
      libelle: r.label,
      entite: r.entity,
      libelleEntite: lx.entite.singulier,
      source: phraseDeLaSource(r.source),
      identite: phraseDeLIdentite(lx, r.match),
      existant: phraseDeLExistant(r.onExisting),
      correspondance: [
        ...Object.entries(r.columns ?? {}).map(([h, c]) => phraseDeColonne(lx, h, c)),
        ...Object.entries(r.constants ?? {}).map(([n, v]) => phraseDeValeurFixe(lx, n, v)),
      ],
      etats,
      circuits: phraseDesCircuits(lx, r.openCircuits),
      roles,
      scenarios: scenarios.map((s) => s.name ?? s.label),
      fichiers: (fichiers.get(ref) ?? []).map((f) => f.name),
    };
  });
  return { section: { reprises, lignes: [...LIGNES_REPRISE] }, reserves, horsChamp: [HORS_CHAMP_REPRISE] };
}

/** La section en Markdown. */
export function repriseEnMarkdown(section) {
  const l = ['## Reprise de données', ''];
  l.push('Reprises déclarées par le modèle. Leur contrôle et leur application sont vérifiés sur des fichiers d\'import d\'essai, fictifs, par les étapes `import` des scénarios (rangs 1 et 3) et par la famille de contrôles « reprise » (rang 4). Aucun rang ne vérifie un fichier réel.');
  l.push('');
  for (const r of section.reprises) {
    l.push(`### ${r.libelle} (\`${r.reprise}\`)`, '');
    l.push(`- Remplit : ${r.libelleEntite} (\`${r.entite}\`), depuis un ${r.source}.`);
    l.push(`- ${r.identite} ${r.existant}`);
    for (const p of r.correspondance) l.push(`- ${p}`);
    for (const p of r.etats) l.push(`- ${p}`);
    if (r.circuits) l.push(`- ${r.circuits}`);
    l.push(`- Lancée par : ${r.roles.length ? r.roles.join(', ') : 'aucun rôle'}.`);
    l.push(`- Exercée par : ${r.scenarios.length ? r.scenarios.map((s) => `« ${s} »`).join(', ') : 'aucun scénario'}${r.fichiers.length ? ` ; fichiers d'essai ${r.fichiers.map((f) => `\`${f}\``).join(', ')}` : ''}.`);
    l.push('');
  }
  for (const ligne of section.lignes) l.push(`- ${ligne}`);
  l.push('');
  return l;
}
