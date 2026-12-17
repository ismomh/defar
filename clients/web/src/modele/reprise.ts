// Phrases de la page « Reprise de données » (maquette UX-R1, validée le 17 décembre 2026 ; docs/client-web.md,
// « Reprise de données ») : format attendu, colonnes, état d'une reprise, journal des fichiers, refus du serveur.
// Fonctions pures : aucune valeur de cellule n'y passe, le serveur n'en sert jamais.
import type { ColonneDeReprise, ComptesDeLot, ExemptionDeReprise, LotDeReprise, MetaApplication, Reprise } from '../api/types';

const ENCODAGES: Record<string, string> = { 'utf-8': 'UTF-8', 'windows-1252': 'Windows-1252', 'iso-8859-1': 'ISO-8859-1', 'iso-8859-15': 'ISO-8859-15' };
const SEPARATEURS: Record<string, string> = { ';': 'point-virgule', ',': 'virgule', '\t': 'tabulation', '|': 'barre verticale' };

export const LIMITE_OCTETS = 10 * 1024 * 1024;
export const LIMITE_LIGNES = 10_000;

/** Nombre au format français, espace fine insécable pour les milliers. */
export const nombre = (n: number): string => new Intl.NumberFormat('fr-FR').format(n);

/** « 1 ligne », « 4 lignes ». */
export const pluriel = (n: number, singulier: string, plurielDuMot = `${singulier}s`): string => `${nombre(n)} ${n > 1 ? plurielDuMot : singulier}`;

export const libelleEncodage = (encodage: string | undefined): string => ENCODAGES[(encodage ?? 'utf-8').toLowerCase()] ?? (encodage ?? 'UTF-8');
export const libelleSeparateur = (separateur: string | undefined): string => SEPARATEURS[separateur ?? ';'] ?? `« ${separateur} »`;

/** « Fichier CSV séparé par des points-virgules, encodé en Windows-1252 ». */
export function phraseDuFormat(reprise: Pick<Reprise, 'source'>): string {
  const separateur = reprise.source.separator ?? ';';
  const pluriels: Record<string, string> = { ';': 'des points-virgules', ',': 'des virgules', '\t': 'des tabulations', '|': 'des barres verticales' };
  const par = pluriels[separateur] ?? `« ${separateur} »`;
  return `Fichier CSV séparé par ${par}, encodé en ${libelleEncodage(reprise.source.encoding)}`;
}

/** Taille d'un fichier : « 48 Ko », « 2,1 Mo ». */
export function taille(octets: number): string {
  if (octets < 1024) return `${nombre(octets)} o`;
  if (octets < 1024 * 1024) return `${nombre(Math.max(1, Math.round(octets / 1024)))} Ko`;
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(octets / (1024 * 1024))} Mo`;
}

const MOTIFS_DE_DATE: Record<string, string> = { DD: 'jour', MM: 'mois', YYYY: 'année', YY: 'année' };

/** Ce qu'une colonne doit contenir, d'après le type du membre et la conversion déclarée. */
export function contenuAttendu(meta: MetaApplication, entite: string, c: ColonneDeReprise): string {
  const phrases: string[] = [];
  const membre = meta.entities[entite]?.members?.[c.member];
  switch (c.type) {
    case 'date':
    case 'datetime': {
      const forme = c.dateFormat ? c.dateFormat.split(/([^A-Z]+)/).map((x) => MOTIFS_DE_DATE[x] ?? (x === '/' ? '/' : x)).join('') : 'année-mois-jour';
      phrases.push(`Date au format ${forme}.`);
      break;
    }
    case 'integer':
      phrases.push('Nombre entier.');
      break;
    case 'decimal':
    case 'amount': {
      const virgule = (c.decimal ?? '.') === ',' ? 'virgule décimale' : 'point décimal';
      const milliers = c.thousands === ' ' ? ', espace pour les milliers' : c.thousands ? `, « ${c.thousands} » pour les milliers` : '';
      phrases.push(`Nombre, ${virgule}${milliers}.`);
      break;
    }
    case 'boolean': {
      const oui = c.true?.length ? c.true.join(' ou ') : 'vrai';
      const non = c.false?.length ? c.false.join(' ou ') : 'faux';
      phrases.push(`${oui} ou ${non}.`);
      break;
    }
    case 'enum': {
      const valeurs = c.values ? Object.keys(c.values) : [];
      if (valeurs.length) phrases.push(`${valeurs.slice(0, -1).join(', ')}${valeurs.length > 1 ? ' ou ' : ''}${valeurs.at(-1)}.`);
      else phrases.push('Une valeur de la liste, par son code ou son libellé.');
      break;
    }
    case 'relation': {
      const cible = membre && 'target' in membre ? meta.entities[String((membre as { target?: string }).target)] : undefined;
      const nom = cible?.label.singular ? ` : ${cible.label.singular}` : '';
      phrases.push(c.split !== undefined ? `Clés d'enregistrements existants, séparées par « ${c.split || ','} »${nom}.` : `Clé d'un enregistrement existant${nom}.`);
      break;
    }
    default:
      phrases.push('Texte.');
  }
  if (!c.required) phrases.push('Peut rester vide.');
  return phrases.join(' ');
}

/** Phrase d'une exemption, déclarée par l'analyste et rappelée à l'opérateur. */
export function phraseDExemption(e: ExemptionDeReprise): string {
  // Le serveur sert la phrase d'une exemption de date (« « Date du besoin » peut être dans le passé ») et le libellé d'une règle.
  return e.kind === 'notInPast' ? e.label : `la règle « ${e.label} » n'est pas appliquée`;
}

export type EtatDeReprise = { ton: 'succes' | 'avert' | 'neutre'; texte: string };

/** État d'une reprise dans la liste : appliquée, ou pas encore faite. */
export function etatDeReprise(r: Pick<Reprise, 'lastApplied'>): EtatDeReprise {
  return r.lastApplied ? { ton: 'succes', texte: 'Appliquée' } : { ton: 'neutre', texte: 'Pas encore faite' };
}

/** « Catégories : 18 créations », « Demandes : 112 créations, 3 modifications » (sans accord à deviner). */
export function phraseDesComptes(meta: MetaApplication, entite: string, comptes: ComptesDeLot): string {
  const nom = meta.entities[entite]?.label.plural ?? 'Enregistrements';
  const morceaux = [pluriel(comptes.created, 'création')];
  if (comptes.updated) morceaux.push(pluriel(comptes.updated, 'modification'));
  return `${nom} : ${morceaux.join(', ')}`;
}

/** Statut d'un lot, en mots, pour le journal et le compte rendu. */
export function statutDuLot(lot: Pick<LotDeReprise, 'status' | 'counts'>): { ton: 'succes' | 'avert' | 'erreur' | 'neutre'; texte: string } {
  if (lot.status === 'applied') return { ton: 'succes', texte: 'Appliqué' };
  if (lot.status === 'rejected') return { ton: 'erreur', texte: "Refusé à l'application" };
  return lot.counts.rejected ? { ton: 'avert', texte: 'Contrôlé, lignes refusées' } : { ton: 'neutre', texte: 'Contrôlé' };
}

/** Colonne « Lignes » du journal. */
export function lignesDuLot(lot: Pick<LotDeReprise, 'status' | 'counts'>): string {
  const c = lot.counts;
  if (lot.status === 'applied') {
    const morceaux = [`${nombre(c.created)} créée${c.created > 1 ? 's' : ''}`];
    if (c.updated) morceaux.push(`${nombre(c.updated)} modifiée${c.updated > 1 ? 's' : ''}`);
    if (c.unchanged) morceaux.push(`${nombre(c.unchanged)} inchangée${c.unchanged > 1 ? 's' : ''}`);
    return morceaux.join(', ');
  }
  if (lot.status === 'rejected') return c.rejected ? `${pluriel(c.rejected, 'ligne refusée', 'lignes refusées')} au moment d'écrire` : 'Données changées depuis le contrôle';
  return c.rejected ? pluriel(c.rejected, 'ligne refusée', 'lignes refusées') : 'Jamais appliqué';
}

/** Libellé d'une issue de ligne. */
export const ISSUES: Record<string, string> = { created: 'À créer', updated: 'À modifier', unchanged: 'Inchangée', rejected: 'Refusée' };
export const ISSUES_APPLIQUEES: Record<string, string> = { created: 'Créée', updated: 'Modifiée', unchanged: 'Inchangée', rejected: 'Refusée' };

/**
 * Message d'un refus de lot (422 de lecture, 409 et 403 de l'application), en mots de l'opérateur ; le serveur ne cite
 * jamais une valeur de cellule, la page non plus.
 */
export function titreDuRefus(code: string): string {
  switch (code) {
    case 'too-large':
    case 'lot-trop-grand':
      return 'Fichier trop gros';
    case 'fichier-illisible':
      return 'Fichier illisible';
    case 'encodage':
      return 'Mauvais encodage';
    case 'colonne-absente':
    case 'colonnes':
      return 'Colonne manquante';
    case 'format':
    case 'pas-un-csv':
      return "Ce fichier n'est pas un fichier CSV";
    case 'import-closed':
      return 'La reprise est fermée';
    case 'import-busy':
      return 'Un autre fichier est en cours pour cette reprise';
    case 'import-not-yours':
      return 'Contrôlé par une autre personne';
    case 'import-applied':
      return 'Déjà appliqué';
    case 'import-file-changed':
      return "Ce n'est pas le fichier contrôlé";
    case 'import-stale':
      return 'Application mise à jour';
    case 'import-plan-changed':
      return "Rien n'a été écrit : les données ont changé depuis le contrôle";
    case 'import-rejected':
      return "Rien n'a été écrit : des lignes sont refusées au moment d'écrire";
    case 'import-has-rejections':
      return 'Ce fichier a des lignes refusées';
    default:
      return "Le fichier n'a pas pu être traité";
  }
}

/** Le fichier choisi ressemble-t-il à un classeur ou à autre chose qu'un CSV ? Contrôle de confort : le serveur décide. */
export function pasUnCsv(nom: string, octetsDeTete: Uint8Array): string | null {
  const zip = octetsDeTete[0] === 0x50 && octetsDeTete[1] === 0x4b;
  const ole = octetsDeTete[0] === 0xd0 && octetsDeTete[1] === 0xcf;
  if (zip || ole || /\.xlsx?$/i.test(nom)) return 'Ce fichier est un classeur Excel. Cette reprise attend un fichier CSV : enregistrez le classeur au format CSV.';
  if (octetsDeTete[0] === 0x25 && octetsDeTete[1] === 0x50 && octetsDeTete[2] === 0x44 && octetsDeTete[3] === 0x46) return 'Ce fichier est un PDF. Cette reprise attend un fichier CSV exporté de l\'ancien outil.';
  return null;
}

/** Empreinte SHA-256 d'un fichier, calculée dans le navigateur (le fichier redéposé doit être celui du contrôle). */
export async function empreinte(contenu: Blob): Promise<string> {
  const octets = await contenu.arrayBuffer();
  const condense = await crypto.subtle.digest('SHA-256', octets);
  return [...new Uint8Array(condense)].map((o) => o.toString(16).padStart(2, '0')).join('');
}

/** Ordre conseillé : chaque reprise après celles qu'elle cite (after), sinon dans l'ordre servi. */
export function ordreConseille(reprises: readonly Reprise[]): Reprise[] {
  const restantes = [...reprises];
  const ordre: Reprise[] = [];
  const placees = new Set<string>();
  while (restantes.length) {
    const i = restantes.findIndex((r) => r.after.every((a) => placees.has(a) || !reprises.some((x) => x.id === a)));
    const r = restantes.splice(i === -1 ? 0 : i, 1)[0]!;
    ordre.push(r);
    placees.add(r.id);
  }
  return ordre;
}
