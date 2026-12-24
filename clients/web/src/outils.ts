// Petits outils sans rapport avec une application : temporisation, clés des données gardées en mémoire.
import { useEffect, useState } from 'react';

/** Valeur rendue après un délai sans changement (saisie de recherche, conditions d'affichage). */
export function useDiffere<T>(valeur: T, delai: number): T {
  const [differee, setDifferee] = useState(valeur);
  useEffect(() => {
    const minuterie = window.setTimeout(() => setDifferee(valeur), delai);
    return () => window.clearTimeout(minuterie);
  }, [valeur, delai]);
  return differee;
}

/**
 * Clés des données gardées en mémoire. Toutes commencent par la clé de l'utilisateur, puis « donnees » :
 * après une écriture, on invalide d'un coup tout ce qui a été lu.
 */
export const cles = {
  donnees: (cle: string) => [cle, 'donnees'] as const,
  enregistrement: (cle: string, entite: string, id: string) => [cle, 'donnees', 'enregistrement', entite, id] as const,
  defauts: (cle: string, entite: string) => [cle, 'donnees', 'defauts', entite] as const,
  liste: (cle: string, entite: string, parametres: unknown) => [cle, 'donnees', 'liste', entite, parametres] as const,
  agregat: (cle: string, entite: string, parametres: unknown) => [cle, 'donnees', 'agregat', entite, parametres] as const,
  lies: (cle: string, entite: string, id: string, relation: string, parametres: unknown) => [cle, 'donnees', 'lies', entite, id, relation, parametres] as const,
  conditions: (cle: string, ecran: string, valeurs: unknown) => [cle, 'donnees', 'conditions', ecran, valeurs] as const,
  taches: (cle: string, page: number) => [cle, 'donnees', 'taches', page] as const,
  nombreDeTaches: (cle: string) => [cle, 'donnees', 'taches', 'nombre'] as const,
  notifications: (cle: string, page: number, nonLues: boolean) => [cle, 'donnees', 'notifications', page, nonLues] as const,
  notification: (cle: string, id: string) => [cle, 'donnees', 'notifications', 'une', id] as const,
  nombreDeNotifications: (cle: string) => [cle, 'donnees', 'notifications', 'nombre'] as const,
  remplacements: (cle: string, vue: 'miens' | 'geres', page: number) => [cle, 'donnees', 'remplacements', vue, page] as const,
  candidats: (cle: string, q: string, absente: boolean, modules: readonly string[]) => [cle, 'donnees', 'remplacements', 'candidats', q, absente, modules] as const,
  parametres: (cle: string) => [cle, 'donnees', 'parametres'] as const,
  historique: (cle: string, entite: string, id: string, page: number) => [cle, 'donnees', 'historique', entite, id, page] as const,
  modifications: (cle: string, entite: string, id: string, lecture: { page: number; order: string; kind: string }) => [cle, 'donnees', 'modifications', entite, id, lecture] as const,
  sorties: (cle: string, entite: string, lecture: { page: number; kind: string }) => [cle, 'donnees', 'sorties', entite, lecture] as const,
  journalDuParametre: (cle: string, ref: string, page: number) => [cle, 'donnees', 'parametres', 'journal', ref, page] as const,
  reprises: (cle: string) => [cle, 'donnees', 'reprises'] as const,
  lotsDeReprise: (cle: string, reprise: string) => [cle, 'donnees', 'reprises', reprise, 'lots'] as const,
  lotDeReprise: (cle: string, reprise: string, lot: string, filtre: { outcome: string | null; column: string | null; page: number }) => [cle, 'donnees', 'reprises', reprise, 'lot', lot, filtre] as const,
  fichier: (cle: string, id: string) => [cle, 'donnees', 'fichier', id] as const,
  essai: (sujet: string) => ['essai', sujet] as const,
};

/** Saisies non enregistrées en cours dans la page : la barre du mode essai s'en sert avant de tout recharger. */
let saisies = 0;
export const saisieEnCours = {
  commencer(): () => void {
    saisies += 1;
    let fini = false;
    return () => {
      if (!fini) saisies -= 1;
      fini = true;
    };
  },
  existe: (): boolean => saisies > 0,
};

/** Un traitement sur plusieurs dossiers est en cours : quitter la page l'arrêterait. */
let traitements = 0;
export const traitementEnCours = {
  commencer(): () => void {
    traitements += 1;
    const liberer = saisieEnCours.commencer();
    let fini = false;
    return () => {
      if (!fini) traitements -= 1;
      fini = true;
      liberer();
    };
  },
  existe: (): boolean => traitements > 0,
};

/** Télécharge un contenu sous un nom de fichier. */
export function telecharger(contenu: Blob, nom: string): void {
  const adresse = URL.createObjectURL(contenu);
  const lien = document.createElement('a');
  lien.href = adresse;
  lien.download = nom;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  window.setTimeout(() => URL.revokeObjectURL(adresse), 1000);
}

/** Initiales d'un nom, pour un avatar (coquille, connexion et écrans). */
export function initiales(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return '?';
  return (mots.length === 1 ? mots[0]!.slice(0, 2) : `${mots[0]![0]}${mots[mots.length - 1]![0]}`).toUpperCase();
}

/** Chemin d'une ressource du thème (logo, police) : seulement celui que sert le serveur de l'application,
 *  /api/meta/assets/<empreinte> ; toute autre valeur est ignorée. */
export function ressourceDuTheme(chemin: unknown): string | null {
  return typeof chemin === 'string' && /^\/api\/meta\/assets\/[0-9a-f]{64}$/.test(chemin) ? chemin : null;
}
