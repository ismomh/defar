// Un geste qui écrit plusieurs éléments à la fois devient une proposition : elle se relit ligne à ligne avant d'être gardée.
import { perimer } from '../api/requetes';
import { ecrireEnFile } from '../api/saisies';
import type { Operation } from '../api/types';
import { aller } from '../cadre/route';

/** Prépare la proposition puis l'ouvre ; `remarques` se lisent sur sa première ligne. */
export async function proposer(demande: string, perimetre: Record<string, unknown>[], operations: Operation[], { remarques = [], fermer }: { remarques?: string[]; fermer?: () => void } = {}) {
  const p = await ecrireEnFile('/api/propositions', { demande, perimetre, operations: operations.map((op, i) => ({ ...op, pourquoi: i ? demande : [`${demande}.`, ...remarques].join(' ') })) });
  void perimer();
  fermer?.();
  requestAnimationFrame(() => aller(`#/propositions/${p.id}`));
}
