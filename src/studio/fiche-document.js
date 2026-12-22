// Fiche d'un document dans le studio (docs/conception-documents.md, section 11, « Studio », étape 7 de la
// section 12) : à gauche l'inventaire du gabarit, au centre la correspondance en phrases, à droite l'aperçu du
// spécimen rendu par la référence à la fin d'un scénario ordinaire pour un persona, avec « Approuver ce rendu ».
//
// La fiche elle-même (ficheDuDocument) ne lit ni le jeu d'essai ni les scénarios, comme toute fiche du studio
// (l'assistant la lit par element_lire) : les choix de l'aperçu (scénarios ordinaires qui créent un enregistrement
// de l'entité du document, personas) sont servis à part, par choixDeLApercu, à la seule page du studio.
import { libelles } from '../lieux.js';
import { libelleParDefaut } from '../resolution.js';
import { resoudre } from '../references.js';
import { cheminDuGabarit, inventaireDe } from '../documents.js';
import { contexteDesSources, entiteDeLaListe, libelleDeLaListe, phraseDeLaColonne, phraseDeLaSource } from '../phrases-documents.js';
import { FICHIER_APPROBATIONS, etatSurLesEmpreintes, lecteurDEspace } from '../approbation.js';
import { cheminsDeLEcran } from './fiches-saisie.js';

/** Inventaire du gabarit (champs lus dans le PDF), ou { absent } / { illisible }. Jamais les octets. */
function inventaireDuGabarit(espace, module, template) {
  const chemin = cheminDuGabarit(module, template);
  const r = espace.ressources?.get(chemin);
  if (!r) return { chemin, absent: true };
  try {
    const inv = inventaireDe(r.octets, r.empreinte);
    return {
      chemin, empreinte: r.empreinte.slice(0, 12), pages: inv.pages,
      champs: inv.champs.map((c) => ({ nom: c.name, type: c.type, ...(c.options ? { options: c.options } : {}), ...(c.multiline ? { multiligne: true } : {}) })),
    };
  } catch {
    return { chemin, illisible: true };
  }
}

/**
 * Lignes répétées d'un document (docs/conception-rapports.md, décision R7) : celles qu'il déclare (rows), puis les champs
 * du gabarit numérotés de 1 à n sous un même préfixe (« lignes.1.quantite », « lignes.2.quantite »…) que rien ne remplit
 * encore. [{ prefixe, nombre, colonnes, etat: 'lie' | 'libre', relation?, liste?, correspondance?, chemins? }].
 */
function rangeesDuDocument(espace, module, contenu, champs, ctx) {
  const vus = new Map();
  for (const c of champs) {
    const m = /^(.+)\.([1-9]\d*)\.([^.]+)$/.exec(c.nom);
    if (!m) continue;
    const g = vus.get(m[1]) ?? { rangs: new Set(), colonnes: new Map(), noms: [] };
    g.rangs.add(Number(m[2])); g.noms.push(c.nom);
    if (!g.colonnes.has(m[3])) g.colonnes.set(m[3], { nom: m[3], type: c.type, typeLabel: TYPES_CHAMP[c.type] ?? c.type });
    vus.set(m[1], g);
  }
  const pris = new Set([...Object.keys(contenu.fields ?? {}), ...(Array.isArray(contenu.blank) ? contenu.blank : [])]);
  const declarees = Object.entries(contenu.rows ?? {}).map(([prefixe, r]) => {
    const colonnes = [...(vus.get(prefixe)?.colonnes.values() ?? [])];
    for (const c of Object.keys(r?.fields ?? {})) if (!colonnes.some((x) => x.nom === c)) colonnes.push({ nom: c, horsGabarit: true });
    const entite = typeof r?.relation === 'string' ? entiteDeLaListe(r.relation, ctx) : null;
    return {
      prefixe, nombre: r?.count ?? 0, colonnes, etat: 'lie', relation: r?.relation ?? null, liste: libelleDeLaListe(r, ctx),
      correspondance: Object.entries(r?.fields ?? {}).map(([colonne, source]) => ({ colonne, source, phrase: phraseDeLaColonne(source, r, ctx) })),
      chemins: entite ? cheminsDeLEcran(espace, module, `${entite.module}:${entite.nom}`) : [],
    };
  });
  const libres = [...vus].filter(([p, g]) => !Object.hasOwn(contenu.rows ?? {}, p) && g.rangs.size > 1 && Math.max(...g.rangs) === g.rangs.size && !g.noms.some((n) => pris.has(n)))
    .map(([prefixe, g]) => ({ prefixe, nombre: g.rangs.size, colonnes: [...g.colonnes.values()], etat: 'libre' }));
  return [...declarees, ...libres];
}

/** Rangée d'un champ numéroté (« complements.2.quantite » → « complements », colonne « quantite »), parmi celles du document, ou null. */
function rangeeDuChamp(nom, rangees) {
  for (const r of rangees) {
    if (!nom.startsWith(`${r.prefixe}.`)) continue;
    const [rang, ...colonne] = nom.slice(r.prefixe.length + 1).split('.');
    if (/^[1-9]\d*$/.test(rang) && Number(rang) <= r.nombre && colonne.length) return { rangees: r, colonne: colonne.join('.') };
  }
  return null;
}

/** Libellé d'un type de champ PDF. */
const TYPES_CHAMP = { text: 'texte', checkbox: 'case à cocher', radio: 'boutons radio', dropdown: 'liste déroulante', list: 'liste', signature: 'signature', button: 'bouton', image: 'image' };

/**
 * Contenu de la fiche d'un document (sans l'entête, que fiches.js pose) : description, entité, gabarit et son
 * inventaire, correspondance en phrases, champs laissés vides, rôles qui l'obtiennent, productions figées, registre
 * des spécimens, approbation écrite (sans rejouer : l'aperçu le fait à la demande), et les choix de ses surfaces.
 */
export function ficheDuDocument(espace, module, nom, contenu) {
  const ctx = contexteDesSources(espace, module, contenu, nom);
  const { lc, entite, etapes, transitions } = ctx;
  const L = libelles(lc);
  const gabarit = typeof contenu.template === 'string' ? inventaireDuGabarit(espace, module, contenu.template) : null;
  const lies = contenu.fields ?? {};
  const vides = new Set(Array.isArray(contenu.blank) ? contenu.blank : []);
  const rangees = rangeesDuDocument(espace, module, contenu, gabarit?.champs ?? [], ctx);
  const inventaire = (gabarit?.champs ?? []).map((c) => {
    const r = rangeeDuChamp(c.nom, rangees);
    const parLaRangee = r?.rangees.correspondance?.some((x) => x.colonne === r.colonne);
    return {
      ...c, typeLabel: TYPES_CHAMP[c.type] ?? c.type,
      etat: lies[c.nom] !== undefined || parLaRangee ? 'lie' : vides.has(c.nom) ? 'vide' : 'libre',
      ...(r ? { rangees: r.rangees.prefixe } : {}),
    };
  });
  const connus = new Set(inventaire.map((c) => c.nom));
  // Correspondance : un champ par ligne, dans l'ordre de l'inventaire, puis ceux que le gabarit ne porte plus.
  const correspondance = [
    ...inventaire.filter((c) => lies[c.nom] !== undefined).map((c) => ({ champ: c.nom, source: lies[c.nom], phrase: phraseDeLaSource(lies[c.nom], ctx) })),
    ...Object.entries(lies).filter(([c]) => !connus.has(c)).map(([c, s]) => ({ champ: c, source: s, phrase: phraseDeLaSource(s, ctx), horsGabarit: true })),
  ];
  const rolesDuModule = Object.entries(lc(`modules/${module}/roles.json`)?.roles ?? {});
  const [specEntite, specAttribut] = typeof contenu.specimens === 'string' ? contenu.specimens.split('.') : [];
  const approbation = lc(FICHIER_APPROBATIONS)?.documents?.[`${module}:${nom}`] ?? null;
  // L'état sur les seules empreintes (gabarit, définition, police) : peu coûteux, rien n'est rejoué ; une version
  // changée depuis l'approbation se voit ici, avant la fabrication (décision 9).
  const surEmpreintes = approbation ? etatSurLesEmpreintes(lecteurDEspace(espace), `${module}:${nom}`) : null;
  return {
    description: contenu.description ?? null,
    entite: entite ? { module: entite.module, nom: entite.nom, label: L.entite(entite.module, entite.nom) } : null,
    gabarit: gabarit ? (({ champs: _c, ...g }) => ({ ...g, nom: contenu.template }))(gabarit) : null,
    inventaire,
    correspondance,
    ...(rangees.length ? { rangees } : {}),
    vides: [...vides].map((c) => ({ champ: c, ...(connus.size && !connus.has(c) ? { horsGabarit: true } : {}) })),
    roles: rolesDuModule.map(([r, d]) => ({ nom: r, label: d?.label ?? r, autorise: Array.isArray(d?.documents) && d.documents.includes(nom) })),
    productions: [...transitions.values()].filter((t) => t.attachTo).map((t) => ({ fonctionnalite: t.fonctionnalite, cycle: t.cycle, transition: t.id, label: t.label, attribut: t.attachTo })),
    ...(specEntite ? { specimens: { entite: specEntite, attribut: specAttribut, label: `${L.entite(module, specEntite)} › ${L.membre(module, specEntite, specAttribut)}` } } : {}),
    approbation: approbation ? {
      scenario: approbation.scenario, enregistrement: approbation.record, persona: approbation.persona, par: approbation.by, le: approbation.at,
      etat: surEmpreintes.etat, ...(surEmpreintes.raison ? { raison: surEmpreintes.raison } : {}),
    } : null,
    // Surfaces de saisie : la définition (jamais montrée telle quelle) et les sources possibles d'un champ.
    definition: contenu,
    choixSources: {
      chemins: entite && entite.module === module ? cheminsDeLEcran(espace, module, entite.nom) : [],
      // Compositions bornées, seules admises par des lignes répétées.
      listes: entite && entite.module === module ? Object.entries(lc(`modules/${module}/domain.json`)?.entities?.[entite.nom]?.relations ?? {})
        .filter(([, d]) => d?.composition && Number.isInteger(d.maxItems)).map(([relation, d]) => ({ relation, label: d.label ?? libelleParDefaut(relation), nombre: d.maxItems })) : [],
      etapes: [...etapes.entries()].map(([ref, e]) => ({ ref, label: `${e.label} (${e.circuitLabel})` })),
      transitions: [...transitions.values()].map((t) => ({ id: t.id, label: t.label, fonctionnalite: t.fonctionnalite })),
      // Attributs fichier de l'entité, où joindre le document produit.
      fichiers: entite ? Object.entries(lc(`modules/${entite.module}/domain.json`)?.entities?.[entite.nom]?.attributes ?? {}).filter(([, d]) => d?.type === 'file').map(([a, d]) => ({ nom: a, label: d?.label ?? libelleParDefaut(a) })) : [],
    },
  };
}

/**
 * Choix de l'aperçu d'un document, lus dans l'espace : les scénarios ordinaires (jamais tenus à l'écart) dont une
 * étape `create` nomme un enregistrement de l'entité du document, et les personas du jeu d'essai ; avec le choix
 * proposé d'office (celui de l'approbation écrite, sinon le premier scénario et le persona de son étape create).
 */
export function choixDeLApercu(espace, module, nom) {
  const def = espace.fichiers.get(`modules/${module}/documents.json`)?.documents?.[nom];
  if (!def) return null;
  const entite = typeof def.entity === 'string' ? resoudre(def.entity, module) : null;
  const scenarios = entite ? scenariosQuiCreent(espace, entite) : [];
  const personas = personasDuJeuDEssai(espace);
  const a = espace.fichiers.get(FICHIER_APPROBATIONS)?.documents?.[`${module}:${nom}`] ?? null;
  const premier = scenarios[0] ?? null;
  const parDefaut = a && scenarios.some((s) => s.id === a.scenario)
    ? { scenario: a.scenario, enregistrement: a.record, persona: a.persona }
    : premier ? { scenario: premier.id, enregistrement: premier.enregistrements[0], persona: premier.persona ?? personas[0]?.id ?? null } : null;
  return { scenarios, personas, parDefaut };
}

/**
 * Scénarios ordinaires (jamais tenus à l'écart) dont une étape `create` nomme un enregistrement de l'entité
 * { module, nom } : [{ id: « module:identifiant », label, enregistrements, persona }], persona celui de la première
 * étape `create` qui la nomme. Partagé par l'aperçu d'un document et par le panneau d'historique de l'aperçu
 * « Ce que verra l'utilisateur » (src/studio/apercu-historique.js).
 */
export function scenariosQuiCreent(espace, entite) {
  const scenarios = [];
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/scenarios\.json$/.exec(f);
    if (!m) continue;
    for (const sc of doc?.scenarios ?? []) {
      if (!sc || sc.holdout || typeof sc.id !== 'string') continue;
      const creations = (sc.steps ?? []).filter((e) => typeof e?.create === 'string' && typeof e.name === 'string'
        && resoudre(e.create, m[1]).module === entite.module && resoudre(e.create, m[1]).nom === entite.nom);
      if (!creations.length) continue;
      scenarios.push({ id: `${m[1]}:${sc.id}`, label: sc.label ?? sc.id, enregistrements: [...new Set(creations.map((e) => e.name))], persona: creations[0].as ?? null });
    }
  }
  return scenarios;
}

/** Personas du jeu d'essai de l'espace : [{ id, label }]. */
export const personasDuJeuDEssai = (espace) => Object.entries(espace.fichiers.get('trial.json')?.personas ?? {}).map(([id, p]) => ({ id, label: p?.label ?? p?.name ?? id }));
