// Session de l'utilisateur. Deux façons de s'authentifier (docs/contrat-api.md, « Authentification »),
// derrière une même interface : le reste du client ne sait pas laquelle est en service.

export interface DemandeDeConnexion {
  /** Mode essai : identifiant du persona choisi. */
  persona?: string;
  /** Adresse (chemin et requête) à retrouver une fois la session ouverte. */
  retour?: string;
}

export interface FournisseurDeSession {
  readonly mode: 'essai' | 'oidc';
  /**
   * Reprend une session déjà ouverte (stockage du navigateur, retour du fournisseur d'identité).
   * Rend l'adresse à afficher quand la reprise l'impose (retour d'authentification), sinon null.
   */
  demarrer(): Promise<string | null>;
  /** Quelqu'un est-il connecté ? */
  estConnecte(): boolean;
  /** Clé qui distingue l'utilisateur connecté (cloisonne les données gardées en mémoire), ou null. */
  cle(): string | null;
  /** Valeur de l'en-tête Authorization des appels à l'API, ou null si personne n'est connecté. */
  autorisation(): Promise<string | null>;
  connecter(demande?: DemandeDeConnexion): Promise<void>;
  deconnecter(): Promise<void>;
  /** La session n'est plus reconnue par le serveur (401) : on l'oublie, sans appel réseau. */
  oublier(): void;
  /** Prévient à chaque changement d'utilisateur ; rend la fonction de désabonnement. */
  abonner(ecouteur: () => void): () => void;
}

/** Petite base commune : abonnés prévenus à chaque changement. */
export class Abonnes {
  private readonly ecouteurs = new Set<() => void>();

  abonner = (ecouteur: () => void): (() => void) => {
    this.ecouteurs.add(ecouteur);
    return () => { this.ecouteurs.delete(ecouteur); };
  };

  prevenir(): void {
    for (const ecouteur of [...this.ecouteurs]) ecouteur();
  }
}

/**
 * Dernière perte de session (le serveur a répondu 401 à un utilisateur connecté) : l'écran de
 * connexion l'explique au lieu de s'afficher sans un mot. Elle est oubliée à la connexion suivante.
 */
export const perteDeSession = { survenue: false };
