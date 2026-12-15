// Reprise de données vue par le client (docs/contrat-api.md, « Reprise de données » ; docs/conception-reprise.md,
// décision 12) : phrases du compte rendu, de la fenêtre, de la marque d'un enregistrement repris.
import type { ComptesDuLot, FenetreDeReprise, LigneDeLot, LotDeReprise, MarqueDeReprise, Reprise } from '../api/types';
import { formaterInstant } from '../formats/dates';

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/** « 3 créées, 1 mise à jour, 2 inchangées, 1 refusée » ; les avertissements à part, s'il y en a. */
export function texteDesComptes(c: ComptesDuLot): string {
  const morceaux = [
    pluriel(c.created, 'créée', 'créées'),
    pluriel(c.updated, 'mise à jour', 'mises à jour'),
    pluriel(c.unchanged, 'inchangée', 'inchangées'),
    pluriel(c.rejected, 'refusée', 'refusées'),
  ];
  return morceaux.join(', ') + (c.warnings ? ` ; ${pluriel(c.warnings, 'avertissement', 'avertissements')}` : '');
}

/** Libellé de l'état d'un lot. */
export function libelleDuStatut(statut: LotDeReprise['status']): string {
  return statut === 'applied' ? 'Appliqué' : statut === 'rejected' ? "Refusé à l'application" : 'Contrôlé à blanc';
}

/** Un lot contrôlé sans aucun refus s'applique ; un lot appliqué ou refusé, jamais. */
export function applicable(lot: Pick<LotDeReprise, 'status' | 'counts'>): boolean {
  return lot.status === 'checked' && lot.counts.rejected === 0;
}

/** Phrase du lot qui vient d'être contrôlé, appliqué ou refusé. */
export function phraseDuLot(lot: Pick<LotDeReprise, 'status' | 'counts' | 'file'>): string {
  const lignes = pluriel(lot.file.lines, 'ligne lue', 'lignes lues');
  if (lot.status === 'applied') return `Lot appliqué : ${lignes}, ${texteDesComptes(lot.counts)}.`;
  if (lot.status === 'rejected') return `Lot refusé à l'application, rien n'a été écrit : ${lignes}, ${texteDesComptes(lot.counts)}.`;
  if (lot.counts.rejected > 0) return `Contrôle à blanc, rien n'a été écrit : ${lignes}, ${texteDesComptes(lot.counts)}. Corrigez le fichier, puis contrôlez-le de nouveau : un lot avec des refus ne s'applique pas.`;
  return `Contrôle à blanc, rien n'a été écrit : ${lignes}, ${texteDesComptes(lot.counts)}. Le lot peut être appliqué, avec le même fichier.`;
}

/** « Ligne 4 », ou « Lignes, ligne 5 » pour une ligne de la feuille des lignes de composition. */
export function texteDeLaLigne(l: Pick<LigneDeLot, 'line' | 'sheet'>): string {
  return l.sheet ? `${l.sheet}, ligne ${l.line}` : `Ligne ${l.line}`;
}

/** État de la fenêtre fixée par l'exploitant. */
export function texteDeLaFenetre(f: FenetreDeReprise, fuseau: string): string {
  if (!f.open) return "La reprise de données est fermée : l'exploitant ne l'a pas ouverte, ou l'instant fixé est passé. Le journal des lots reste lisible.";
  return f.until ? `La reprise de données est ouverte jusqu'au ${formaterInstant(f.until, fuseau)}.` : 'La reprise de données est ouverte.';
}

/** Fichiers que le sélecteur propose, selon le format déclaré de la reprise. */
export function fichiersAcceptes(r: Pick<Reprise, 'source'>): string {
  return r.source.format === 'csv' ? '.csv,text/csv' : '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
}

/** Marque d'un enregistrement repris : d'où il vient, par qui, quand. */
export function phraseDeLaMarque(m: MarqueDeReprise, fuseau: string): string {
  const acte = m.outcome === 'updated' ? 'Mis à jour' : 'Repris';
  return `${acte} par la reprise « ${m.label} », par ${m.by.label} le ${formaterInstant(m.at, fuseau)}`;
}
