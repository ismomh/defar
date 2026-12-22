// Ce que le bon de livraison dit des documents d'un enregistrement (docs/conception-documents.md, décision 9 et
// section 10 ; docs/fabrication.md, « Bon de livraison ») : la section « Documents », dès qu'un document est
// déclaré. Pour chacun : l'entité, le gabarit (nom, empreinte abrégée, champs liés et laissés vides), les rôles qui
// l'obtiennent à la demande, les transitions qui le produisent, les emplacements de signature et l'état de son
// approbation (signoffs.json), recalculé : empreintes du gabarit, de l'élément et de la police, puis rejeu du
// scénario de l'approbation dans la référence et recomparaison des valeurs des champs.
//
// Réserves : document non approuvé sur sa version courante ; document approuvé sur un autre rendu (un scénario
// disparu, ou qui ne se rejoue plus, vaut aussi cette réserve). Les avertissements document-revele-membre et
// champ-de-gabarit-libre sont déjà des réserves « Avertissement du validateur » : ils ne sont pas répétés ici.
// Lignes fixes quand un emplacement de signature existe ; lignes « hors du champ » dès qu'un document est déclaré.
import { etatDesApprobations } from '../approbation.js';

/** Lignes fixes dès qu'un document porte un emplacement de signature (section 10). */
export const LIGNES_SIGNATURE = [
  'Une image de signature illustre la décision consignée à l\'historique ; elle n\'en est pas la preuve. La preuve est l\'entrée d\'historique (personne authentifiée, instant), et l\'intégrité du document figé tient à son empreinte.',
  'L\'empreinte d\'un document figé est propre à la cible qui l\'a produit.',
  'Les parties à implémenter voient toutes les données, spécimens de signature compris : la garantie « lisible par le seul rendu » ne vaut que pour le modèle.',
];

/** Lignes « hors du champ » dès qu'un document est déclaré (section 10). */
export const HORS_CHAMP_DOCUMENTS = [
  'Aspect visuel des documents produits par la cible (coupures de ligne, apparence des champs) : seules les valeurs placées dans chaque champ sont vérifiées ; l\'aspect est approuvé par l\'analyste sur le rendu de la référence.',
  'Gabarits versionnés : un document est produit avec le gabarit de la version en service (chantier 8).',
  'Signature électronique à certificat.',
];

const abreger = (h) => (typeof h === 'string' ? h.slice(0, 12) : null);

/**
 * Section « Documents » : { section, reserves, horsChamp } (section null pour un modèle sans document).
 * `lecteur` : lecteurDeProjet(projet) (fichiers lus et ressources) ; `execution` : { modele, essai, ressources,
 * implementations } pour rejouer les scénarios d'approbation (sans lui, seules les empreintes sont recalculées).
 */
export async function decrireDocuments({ modele, lecteur, execution = null }) {
  const refs = Object.keys(modele.documents ?? {}).sort();
  if (!refs.length) return { section: null, reserves: [], horsChamp: [] };
  const etats = new Map((await etatDesApprobations(lecteur, refs, { execution })).map((e) => [e.document, e]));
  const reserves = [];
  const documents = refs.map((ref) => {
    const d = modele.documents[ref];
    const lies = Object.values(d.fields ?? {}).filter((x) => !x?.row).length;
    const rangees = Object.values(d.rows ?? {}).map((r) => ({ liste: modele.entities?.[d.entity]?.members?.[r.relation]?.label ?? r.relation, nombre: r.count }));
    const vides = (d.blank ?? []).length;
    const roles = Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => (r.documents ?? []).includes(ref)).map(([k, r]) => ({ role: k, libelle: r.label ?? k }));
    const productions = [];
    for (const w of modele.workflows ?? []) {
      for (const t of w.transitions ?? []) {
        for (const a of t.onComplete ?? []) if (a?.produce?.document === ref) productions.push({ transition: t.id, libelle: t.label ?? t.id, attribut: a.produce.attachTo });
      }
    }
    const signatures = Object.entries(d.fields ?? {}).filter(([, s]) => s?.show === 'signature').map(([champ]) => champ);
    const e = etats.get(ref);
    const approbation = e.approbation
      ? { etat: e.etat, par: e.approbation.by, le: e.approbation.at, scenario: e.approbation.scenario, enregistrement: e.approbation.record, persona: e.approbation.persona, ...(e.raison && e.etat !== 'approuve' ? { raison: e.raison } : {}), ...(e.ecarts ? { ecarts: e.ecarts } : {}) }
      : { etat: 'non-approuve' };
    if (e.etat === 'non-approuve') reserves.push(`Document « ${d.label} » (${ref}) non approuvé sur sa version courante : aucune approbation de son rendu (signoffs.json) ; l'analyste l'approuve depuis la fiche du document, dans le studio.`);
    if (e.etat === 'version-changee') reserves.push(`Document « ${d.label} » (${ref}) non approuvé sur sa version courante : ${e.raison}.`);
    if (e.etat === 'autre-rendu') reserves.push(`Document « ${d.label} » (${ref}) approuvé sur un autre rendu : ${e.raison} (scénario « ${e.approbation.scenario} », enregistrement « ${e.approbation.record} », persona « ${e.approbation.persona} »).`);
    return {
      document: ref, libelle: d.label, entite: d.entity, libelleEntite: libelleEntite(modele, d.entity),
      gabarit: { nom: d.template?.name ?? null, empreinte: abreger(d.template?.resource), lies, vides, ...(rangees.length ? { rangees } : {}) },
      roles, productions, signatures, approbation,
    };
  });
  const lignes = documents.some((x) => x.signatures.length) ? [...LIGNES_SIGNATURE] : [];
  return { section: { documents, lignes }, reserves, horsChamp: [...HORS_CHAMP_DOCUMENTS] };
}

function libelleEntite(modele, ref) {
  const l = modele.entities?.[ref]?.label;
  return (l && typeof l === 'object' ? l.singular : l) ?? ref.split(':').pop();
}

const ETATS = {
  'non-approuve': 'non approuvé',
  'version-changee': 'non approuvé sur sa version courante',
  'autre-rendu': 'approuvé sur un autre rendu',
  approuve: 'approuvé',
};

/** La section en Markdown. */
export function documentsEnMarkdown(section) {
  const l = ['## Documents', ''];
  l.push('Documents d\'un enregistrement déclarés par le modèle. Leurs valeurs canoniques sont vérifiées par les constats `document` des scénarios (rangs 1 et 3) et par la famille de contrôles « documents » (rang 4) ; l\'aspect de leur rendu est approuvé par l\'analyste sur la référence (signoffs.json), et le bon rejoue le scénario de chaque approbation.');
  l.push('');
  l.push('| Document | Entité | Gabarit | À la demande | Produit par | Signatures | Approbation |');
  l.push('|---|---|---|---|---|---|---|');
  const cellule = (s) => String(s).replaceAll('|', '\\|').replaceAll('\n', ' ');
  for (const d of section.documents) {
    const gabarit = `${d.gabarit.nom ?? '—'} (\`${d.gabarit.empreinte ?? '—'}\`), ${d.gabarit.lies} champ(s) lié(s), ${d.gabarit.vides} laissé(s) vide(s)${(d.gabarit.rangees ?? []).map((r) => `, ${r.nombre} ligne(s) prévue(s) pour « ${r.liste} »`).join('')}`;
    const roles = d.roles.length ? d.roles.map((r) => r.libelle).join(', ') : '—';
    const productions = d.productions.length ? d.productions.map((p) => `${p.libelle} (joint à \`${p.attribut}\`)`).join(', ') : '—';
    const signatures = d.signatures.length ? d.signatures.map((s) => `\`${s}\``).join(', ') : '—';
    const a = d.approbation;
    const approbation = a.etat === 'non-approuve' ? 'non approuvé'
      : `${ETATS[a.etat]}${a.par ? `, par ${a.par}${a.le ? ` le ${String(a.le).slice(0, 10)}` : ''}` : ''} (scénario \`${a.scenario}\`, \`${a.enregistrement}\`, pour ${a.persona})${a.raison ? ` : ${a.raison}` : ''}`;
    l.push(`| ${cellule(d.libelle)} (\`${d.document}\`) | ${cellule(d.libelleEntite)} | ${cellule(gabarit)} | ${cellule(roles)} | ${cellule(productions)} | ${signatures} | ${cellule(approbation)} |`);
  }
  l.push('');
  for (const ligne of section.lignes) l.push(`- ${ligne}`);
  if (section.lignes.length) l.push('');
  return l;
}
