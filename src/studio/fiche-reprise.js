// Fiche d'une reprise de données dans le studio (docs/conception-reprise.md, section 13, « Studio », étape 5 de la
// section 15) : à gauche l'inventaire du fichier d'import d'essai choisi (en-têtes, type deviné, cellules vides,
// valeurs distinctes, vingt au plus), au centre la correspondance en phrases et les colonnes sans correspondance, à
// droite le compte rendu du contrôle de ce fichier par la référence, sur l'état du brouillon.
//
// La fiche elle-même (ficheDeLaReprise) ne lit ni le jeu d'essai ni le moteur, comme toute fiche du studio
// (l'assistant la lit par element_lire) : elle lit les scénarios pour savoir quel fichier une reprise joue, sans en
// montrer le contenu. Le compte rendu est servi à part (controleALaReference, route GET /api/reprises/controle).
import { libelles } from '../lieux.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { choixDeLaReprise } from '../edition.js';
import { inventaireDuFichierDImport, reprisesDuFichier } from '../inventaires-reprise.js';
import {
  phraseDeCircuits, phraseDeColonne, phraseDeLignes, phraseDEtats, phraseDExistant, phraseDIdentite, phraseDeSource, phraseDeValeurFixe, phrasesDExemptions,
} from '../phrases-reprise.js';
import { creerMoteur } from '../execution/moteur.js';
import { creerApi } from '../execution/api.js';
import { transportLocal } from '../execution/scenarios.js';
import { permises } from '../execution/reprise.js';

/** Extensions des fichiers d'import selon le format de la source. */
const EXTENSIONS = { csv: /\.(csv|txt)$/i, xlsx: /\.xlsx$/i };

/** Fichiers d'import d'essai d'un module (ressources sous imports/) : [{ nom, chemin, joue, taille }]. */
export function fichiersDImportDuModule(espace, module, reprise = null) {
  const prefixe = `modules/${module}/imports/`;
  return [...(espace.ressources ?? new Map())].filter(([c]) => c.startsWith(prefixe)).sort(([a], [b]) => a.localeCompare(b))
    .map(([chemin, r]) => ({
      nom: chemin.slice(prefixe.length), chemin, taille: r.octets?.length ?? r.taille ?? null,
      ...(reprise ? { joue: reprisesDuFichier(espace, chemin).some((x) => x.reprise === reprise) } : {}),
    }));
}

/**
 * Fichier d'essai montré par la fiche : celui demandé s'il est un fichier d'import du module, sinon le premier qu'un
 * scénario joue avec cette reprise, sinon le premier du format de sa source ; null s'il n'y en a aucun.
 */
export function fichierChoisi(fichiers, contenu, demande = null) {
  if (demande && fichiers.some((f) => f.nom === demande)) return demande;
  const joue = fichiers.find((f) => f.joue);
  if (joue) return joue.nom;
  const motif = EXTENSIONS[contenu?.source?.format];
  return fichiers.find((f) => motif?.test(f.nom))?.nom ?? null;
}

/** Colonnes de l'inventaire sans correspondance, et colonnes déclarées que le fichier ne porte pas. */
function colonnesDuFichier(inventaire, contenu) {
  if (!inventaire || inventaire.erreur) return { sansCorrespondance: [], absentes: [] };
  const feuille = contenu.source?.format === 'xlsx'
    ? inventaire.feuilles.find((f) => f.nom === contenu.source.sheet) ?? null
    : inventaire.feuilles[0] ?? null;
  const declarees = Object.keys(contenu.columns ?? {});
  const entetes = (feuille?.colonnes ?? []).map((c) => c.entete).filter((h) => typeof h === 'string' && h !== '');
  const lignes = contenu.lines ? inventaire.feuilles.find((f) => f.nom === contenu.lines.sheet) ?? null : null;
  const declareesLignes = [contenu.lines?.parent, ...Object.keys(contenu.lines?.columns ?? {})].filter(Boolean);
  const entetesLignes = (lignes?.colonnes ?? []).map((c) => c.entete).filter((h) => typeof h === 'string' && h !== '');
  return {
    sansCorrespondance: [
      ...entetes.filter((h) => !declarees.includes(h)).map((h) => ({ colonne: h })),
      ...(lignes ? entetesLignes.filter((h) => !declareesLignes.includes(h)).map((h) => ({ colonne: h, feuille: lignes.nom })) : []),
    ],
    absentes: feuille ? declarees.filter((h) => !entetes.includes(h)) : [],
    ...(contenu.source?.format === 'xlsx' && !feuille ? { feuilleAbsente: contenu.source.sheet } : {}),
  };
}

/**
 * Contenu de la fiche d'une reprise (sans l'entête, que fiches.js pose) : description, entité, source, identité,
 * conduite sur l'existant, fichiers d'essai du module et inventaire du fichier choisi (jamais ses octets),
 * correspondance en phrases, colonnes sans correspondance, valeurs fixes, états, circuits, exemptions, lignes de
 * composition, rôles du module qui peuvent la lancer, et les choix de ses surfaces de saisie.
 */
export function ficheDeLaReprise(espace, module, nom, contenu, { fichier: demande = null } = {}) {
  const lc = lecteurAvecCatalogue(espace);
  const L = libelles(lc);
  const ref = typeof contenu.entity === 'string' ? contenu.entity : '';
  const [moduleEntite, nomEntite] = ref.includes(':') ? ref.split(':') : [module, ref];
  const fichiers = fichiersDImportDuModule(espace, module, nom);
  const choisi = fichierChoisi(fichiers, contenu, demande);
  const inventaire = choisi ? inventaireDuFichierDImport(espace, `modules/${module}/imports/${choisi}`, { reprise: nom }) : null;
  const colonnes = colonnesDuFichier(inventaire, contenu);
  const rolesDuModule = Object.entries(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {});
  return {
    description: contenu.description ?? null,
    entite: nomEntite ? { module: moduleEntite, nom: nomEntite, label: L.entite(moduleEntite, nomEntite), dependance: moduleEntite !== module } : null,
    source: { ...(contenu.source ?? {}), phrase: phraseDeSource(contenu.source ?? {}) },
    identite: phraseDIdentite(L, module, ref, contenu.match),
    existant: { onExisting: contenu.onExisting ?? 'reject', phrase: phraseDExistant(contenu.onExisting) },
    fichiers,
    fichier: choisi,
    inventaire: inventaire ? (({ reprises: _r, ...i }) => i)(inventaire) : null,
    correspondance: Object.entries(contenu.columns ?? {}).map(([colonne, c]) => ({
      colonne, membre: c?.member ?? null, phrase: phraseDeColonne(L, module, ref, colonne, c ?? {}),
      ...(colonnes.absentes.includes(colonne) ? { absenteDuFichier: true } : {}),
    })),
    sansCorrespondance: colonnes.sansCorrespondance,
    ...(colonnes.feuilleAbsente ? { feuilleAbsente: colonnes.feuilleAbsente } : {}),
    valeursFixes: Object.entries(contenu.constants ?? {}).map(([membre, valeur]) => ({ membre, valeur, phrase: phraseDeValeurFixe(L, module, ref, membre, valeur) })),
    etats: Object.entries(contenu.states ?? {}).map(([membre, codes]) => ({ membre, codes, phrase: phraseDEtats(L, module, ref, membre, codes) })),
    circuits: { ...(contenu.openCircuits ? { auteur: contenu.openCircuits.author } : {}), phrase: phraseDeCircuits(L, module, ref, contenu.openCircuits) },
    exemptions: [
      ...(contenu.exempt?.notInPast ?? []).map((membre) => ({ membre })),
      ...(contenu.exempt?.rules ?? []).map((regle) => ({ regle })),
    ].map((x, i) => ({ ...x, phrase: phrasesDExemptions(L, module, ref, contenu.exempt)[i] })),
    lignes: contenu.lines ? { ...contenu.lines, phrase: phraseDeLignes(L, module, ref, contenu.lines) } : null,
    roles: rolesDuModule.map(([r, d]) => ({ nom: r, label: d?.label ?? r, autorise: Array.isArray(d?.imports) && d.imports.includes(nom) })),
    // Surfaces de saisie : la définition (jamais montrée telle quelle) et les choix des listes.
    definition: contenu,
    choix: choixDeLaReprise(espace, module, ref),
  };
}

/**
 * Persona du compte rendu : celui de la première étape import d'un scénario qui joue ce fichier avec cette reprise,
 * sinon le premier persona du jeu d'essai que ses rôles autorisent à lancer la reprise ; null s'il n'y en a aucun.
 */
function personaDuControle(contexte, moteur, ref, fichier, module) {
  for (const sc of contexte.essai?.scenarios ?? []) {
    if (!sc || sc.holdout) continue;
    for (const e of sc.steps ?? []) {
      const r = typeof e?.import === 'string' ? (e.import.includes(':') ? e.import : `${sc.module ?? module}:${e.import}`) : null;
      if (r === ref && (e.file?.name ?? e.file) === fichier && typeof e.as === 'string') return e.as;
    }
  }
  for (const id of Object.keys(contexte.essai?.personas ?? {})) {
    try { if (permises(moteur, moteur.session(id)).includes(ref)) return id; } catch { /* persona sans session */ }
  }
  return null;
}

/** Lignes du compte rendu montrées : refusées d'abord, puis avec avertissement, au plus `max`. */
const LIGNES_MONTREES = 50;

/**
 * Compte rendu du contrôle à blanc d'un fichier d'import d'essai par la référence, sur l'état de l'espace (le
 * brouillon s'il est ouvert), après le chargement du jeu d'essai : `contexte` est celui de l'aperçu (contexteDExecution,
 * même empreinte de l'espace, ressources comprises). Un moteur neuf est créé à chaque appel, la fenêtre de reprise
 * ouverte comme à l'essai. `empreinte` : celle du fichier dans l'espace. Rend { ok, persona, lot: { status, counts, ignoredColumns, file }, lignes, total } ou
 * { ok: false, raison }.
 */
export async function controleALaReference(contexte, { module, nom, fichier, empreinte, persona = null }) {
  const ref = `${module}:${nom}`;
  const r = contexte.modele.imports?.[ref];
  if (!r) return { ok: false, raison: `la reprise « ${ref} » n'existe pas dans le modèle résolu` };
  // Les ressources du modèle résolu sont rangées par empreinte (SHA-256 des octets), celle du fichier de l'espace.
  const octets = empreinte ? contexte.ressources?.get(empreinte)?.octets : null;
  if (!octets) return { ok: false, raison: `le fichier d'import d'essai « ${fichier} » n'est pas déposé dans le module` };
  const moteur = creerMoteur(contexte.modele, { implementations: contexte.implementations, essai: contexte.essai, ressources: contexte.ressources });
  moteur.reinitialiser();
  const qui = persona ?? personaDuControle(contexte, moteur, ref, fichier, module);
  if (!qui) return { ok: false, raison: 'aucun persona du jeu d\'essai ne peut lancer cette reprise : donnez la rubrique imports à l\'un de ses rôles' };
  const appel = transportLocal(creerApi(moteur));
  const base = `/api/imports/${module}/${nom}`;
  const mediaType = /\.xlsx$/i.test(fichier) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv';
  const rep = await appel('POST', `${base}/check`, { persona: qui, fichier: { name: fichier, mediaType, octets } });
  if (rep.status >= 300) return { ok: false, persona: qui, raison: rep.corps?.detail ?? rep.corps?.title ?? `contrôle refusé (${rep.status})`, code: rep.corps?.code ?? null };
  const lot = rep.corps;
  const toutes = [];
  for (let page = 1; ; page += 1) {
    const lu = await appel('GET', `${base}/runs/${lot.id}`, { persona: qui, requete: { outcome: 'all', page, size: 1000 } });
    if (lu.status >= 300) break;
    toutes.push(...(lu.corps.items ?? []));
    if (!lu.corps.items?.length || toutes.length >= lu.corps.total) break;
  }
  const refusees = toutes.filter((l) => l.outcome === 'rejected');
  const averties = toutes.filter((l) => l.outcome !== 'rejected' && l.errors?.length);
  const montrees = [...refusees, ...averties].slice(0, LIGNES_MONTREES);
  return {
    ok: true, persona: qui,
    lot: { status: lot.status, counts: lot.counts, ignoredColumns: lot.ignoredColumns ?? [], file: lot.file },
    lignes: montrees, total: refusees.length + averties.length,
  };
}
