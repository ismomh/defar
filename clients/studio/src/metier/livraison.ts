// Livraison : ce que dit un bon, et où en est la version à mettre en service. Calcul pur, testé sans page.
import type { ProjetWeb } from '../api/types';
import { jour, heure, pluriel } from '../atelier/base';

type Ton = 'neutre' | 'accent' | 'ajoute' | 'modifie' | 'retire';
export const TONS: Record<string, Ton> = { reussi: 'ajoute', reserve: 'modifie', echoue: 'retire', 'en-cours': 'accent' };

/** Verdict d'un bon : [en mots, ton]. */
export function verdict(b: any): [string, Ton] {
  if (!b.conforme) return b.verdict === 'incomplet' ? ['Incomplet', 'modifie'] : ['Non conforme', 'retire'];
  if (b.perime) return ['Périmé', 'modifie'];
  return b.verdict === 'conforme' ? ['Conforme', 'ajoute'] : ['Conforme avec réserves', 'modifie'];
}
export function phraseVerdict(b: any): string {
  if (!b.conforme) return 'Une vérification a échoué. Ce bon ne peut pas être signé.';
  if (b.perime) return `Il était ${b.total ? `conforme avec ${pluriel(b.total, 'réserve')}` : 'conforme'}, mais le modèle a changé depuis.`;
  const reste = b.total - b.lues;
  const suite = b.signatures.some((s: any) => s.signe) ? 'Il est signé.' : reste ? `Il reste ${pluriel(reste, 'réserve')} à lire avant de signer.` : b.total ? 'Les réserves sont lues : le bon peut être signé.' : 'Le bon peut être signé.';
  return `Tout ce qui pouvait être vérifié l'a été, sans échec. ${suite}`;
}

/** Numéro proposé : celui du projet s'il dépasse la version en service, sinon le suivant. */
export function numeroPropose(m: { version: string; enService: { version: string } | null }): string {
  const nombres = (v: string) => v.split('.').map(Number);
  const a = nombres(m.version);
  const b = nombres(m.enService?.version ?? '0.0.0');
  const ecart = a.map((x, i) => x - b[i]!).find((x) => x) ?? 0;
  return ecart > 0 ? m.version : `${b[0]}.${b[1]! + 1}.0`;
}

export const taille = (octets: number) => (octets < 1e6 ? `${Math.max(1, Math.round(octets / 1e3))} ko` : `${Math.round(octets / 1e6)} Mo`);
export const quelleVersion = (c: any) => `la version publiée le ${jour(c.date)} à ${heure(c.date)}${c.par?.nom ? ` par ${c.par.nom}` : ''} : « ${c.phrase} »`;

/** Ce qui empêche cette personne de fabriquer maintenant, ou null. `m` : l'effet sur les données ; `f` : l'état de la fabrique. */
export function empechement(w: ProjetWeb, m: any, f: any): string | null {
  if (w.archive) return 'Ce projet est archivé : rouvrez-le pour en fabriquer une version.';
  if (w.droit !== 'responsable') return `Un responsable du projet peut fabriquer une version. Votre droit sur ce projet est ${w.droit === 'concepteur' ? 'Concepteur' : 'Lecteur'}.`;
  if (m.brouillon) return 'Un brouillon est en cours : publiez-le ou abandonnez-le avant de fabriquer une version.';
  if (w.main && w.main.id !== w.moi.id) return `${w.main.nom} a la main sur ce projet : attendez que la main soit rendue.`;
  if (m.enAttente) return 'Répondez d\'abord aux questions sur les données.';
  return f.enMarche ? null : 'La fabrique du studio ne répond pas.';
}
export function titreDEchec({ echecs: x }: any): string {
  if (!x?.total) return 'La fabrication s\'est interrompue';
  if (x.rang === 1 && x.lignes.every((l: any) => !l.scenario)) return 'La version n\'est pas prête : aucun scénario ne la vérifie';
  const quoi = x.rang === 0 ? pluriel(x.total, 'erreur du modèle', 'erreurs du modèle') : `${pluriel(x.total, [1, 3].includes(x.rang) ? 'scénario' : 'vérification')} ${x.total > 1 ? 'ont' : 'a'} échoué`;
  return `La version n'est pas prête : ${quoi}`;
}
