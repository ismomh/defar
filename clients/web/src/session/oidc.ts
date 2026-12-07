// Session OIDC : parcours « code d'autorisation avec PKCE » (bibliothèque oidc-client-ts), avec
// l'émetteur, le client et la portée servis par /api/meta/public. Le jeton d'accès est envoyé en
// porteur sur chaque appel ; il est renouvelé en silence quand il a expiré.
import type { UserManager } from 'oidc-client-ts';
import { Abonnes, type DemandeDeConnexion, type FournisseurDeSession } from './fournisseur';

/** Chemin de retour du fournisseur d'identité (à déclarer comme adresse de redirection du client). */
export const CHEMIN_DE_RETOUR = '/oidc/retour';

/** Ce que la session lit d'un utilisateur OIDC. */
export interface UtilisateurOidc {
  access_token: string;
  token_type?: string;
  expired?: boolean;
  profile?: { sub?: string };
  state?: unknown;
}

/** La part du gestionnaire OIDC dont la session se sert (celle que les tests remplacent). */
export interface GestionnaireOidc {
  getUser(): Promise<UtilisateurOidc | null>;
  signinRedirect(args?: { state?: unknown }): Promise<void>;
  signinCallback(url?: string): Promise<UtilisateurOidc | undefined | void>;
  signinSilent(): Promise<UtilisateurOidc | null>;
  signoutRedirect(): Promise<void>;
  removeUser(): Promise<void>;
}

export interface ParametresOidc {
  issuer: string | null;
  clientId: string | null;
  scope?: string;
}

/** Réglages du gestionnaire : code d'autorisation, PKCE (activé d'office par la bibliothèque). */
export function reglagesOidc(parametres: ParametresOidc, origine: string) {
  if (!parametres.issuer || !parametres.clientId) {
    throw new Error("L'authentification n'est pas configurée sur le serveur (émetteur ou client OIDC absent).");
  }
  return {
    authority: parametres.issuer,
    client_id: parametres.clientId,
    redirect_uri: `${origine}${CHEMIN_DE_RETOUR}`,
    post_logout_redirect_uri: `${origine}/`,
    response_type: 'code',
    scope: parametres.scope || 'openid profile',
    automaticSilentRenew: false,
  };
}

/**
 * Gestionnaire réel : la session y est gardée dans sessionStorage, comme en mode essai. La bibliothèque
 * (≈ 67 Ko) n'est chargée qu'au premier appel : une application en mode essai ne la télécharge jamais.
 */
export function creerGestionnaireOidc(parametres: ParametresOidc, origine: string = window.location.origin): GestionnaireOidc {
  const reglages = reglagesOidc(parametres, origine);
  let gestionnaire: Promise<UserManager> | null = null;
  const charger = () => (gestionnaire ??= import('oidc-client-ts').then(({ UserManager, WebStorageStateStore }) => new UserManager({
    ...reglages,
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
  })));
  return {
    getUser: async () => (await charger()).getUser(),
    signinRedirect: async (args) => (await charger()).signinRedirect(args),
    signinCallback: async (url) => (await charger()).signinCallback(url),
    signinSilent: async () => (await charger()).signinSilent(),
    signoutRedirect: async () => (await charger()).signoutRedirect(),
    removeUser: async () => (await charger()).removeUser(),
  };
}

/** Adresse interne sûre : un chemin de l'application, jamais une adresse externe. */
export function retourSur(adresse: unknown): string {
  return typeof adresse === 'string' && adresse.startsWith('/') && !adresse.startsWith('//') ? adresse : '/';
}

export class SessionOidc implements FournisseurDeSession {
  readonly mode = 'oidc' as const;
  private utilisateur: UtilisateurOidc | null = null;
  private renouvellement: Promise<UtilisateurOidc | null> | null = null;
  private readonly abonnes = new Abonnes();

  constructor(
    private readonly gestionnaire: GestionnaireOidc,
    /** Chemin de la page au démarrage (window.location.pathname). */
    private readonly chemin: () => string = () => window.location.pathname,
  ) {}

  async demarrer(): Promise<string | null> {
    if (this.chemin() === CHEMIN_DE_RETOUR) {
      // Retour du fournisseur d'identité : on échange le code contre les jetons.
      try {
        const utilisateur = await this.gestionnaire.signinCallback();
        this.utilisateur = utilisateur ?? null;
        const etat = utilisateur?.state;
        return retourSur(etat !== null && typeof etat === 'object' ? (etat as { retour?: unknown }).retour : null);
      } catch {
        // Retour rejoué ou refusé : l'écran de connexion se présente de nouveau.
        this.utilisateur = null;
        return '/';
      }
    }
    const garde = await this.gestionnaire.getUser().catch(() => null);
    if (garde && garde.expired) this.utilisateur = await this.renouveler();
    else this.utilisateur = garde ?? null;
    return null;
  }

  estConnecte(): boolean {
    return this.utilisateur !== null;
  }

  cle(): string | null {
    return this.utilisateur ? this.utilisateur.profile?.sub ?? 'utilisateur' : null;
  }

  async autorisation(): Promise<string | null> {
    if (!this.utilisateur) return null;
    if (this.utilisateur.expired) {
      const renouvele = await this.renouveler();
      if (!renouvele) {
        this.oublier();
        return null;
      }
      this.utilisateur = renouvele;
    }
    return `Bearer ${this.utilisateur.access_token}`;
  }

  /** Envoie le navigateur chez le fournisseur d'identité ; la page est quittée. */
  connecter(demande: DemandeDeConnexion = {}): Promise<void> {
    return this.gestionnaire.signinRedirect({ state: { retour: retourSur(demande.retour) } });
  }

  async deconnecter(): Promise<void> {
    const connecte = this.utilisateur !== null;
    this.utilisateur = null;
    if (connecte) this.abonnes.prevenir();
    try {
      // Ferme aussi la session chez le fournisseur d'identité.
      await this.gestionnaire.signoutRedirect();
    } catch {
      await this.gestionnaire.removeUser().catch(() => undefined);
    }
  }

  oublier(): void {
    if (this.utilisateur === null) return;
    this.utilisateur = null;
    void this.gestionnaire.removeUser().catch(() => undefined);
    this.abonnes.prevenir();
  }

  abonner = (ecouteur: () => void): (() => void) => this.abonnes.abonner(ecouteur);

  /** Renouvellement silencieux, un seul à la fois ; null s'il échoue. */
  private renouveler(): Promise<UtilisateurOidc | null> {
    this.renouvellement ??= this.gestionnaire.signinSilent()
      .catch(() => null)
      .finally(() => { this.renouvellement = null; });
    return this.renouvellement;
  }
}
