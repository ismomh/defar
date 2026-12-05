// Session du mode essai : l'utilisateur est un persona du jeu d'essai, envoyé en HTTP Basic
// (« persona:nimporte » : le mot de passe est ignoré par le serveur). Le choix est gardé dans
// sessionStorage : il tient le temps de l'onglet, et deux onglets peuvent jouer deux personas.
import { Abonnes, type DemandeDeConnexion, type FournisseurDeSession } from './fournisseur';

export const CLE_PERSONA = 'defar.essai.persona';

/** Base64 d'un texte en UTF-8 (btoa seul ne traite que le latin-1). */
export function base64(texte: string): string {
  const octets = new TextEncoder().encode(texte);
  let binaire = '';
  for (const octet of octets) binaire += String.fromCharCode(octet);
  return btoa(binaire);
}

/** En-tête Authorization du mode essai pour un persona. */
export const enteteBasic = (persona: string): string => `Basic ${base64(`${persona}:essai`)}`;

/** Stockage qui ne lève jamais (navigation privée, stockage désactivé). */
function lire(stockage: Storage | null, cle: string): string | null {
  try {
    return stockage?.getItem(cle) ?? null;
  } catch {
    return null;
  }
}

function ecrire(stockage: Storage | null, cle: string, valeur: string | null): void {
  try {
    if (valeur === null) stockage?.removeItem(cle);
    else stockage?.setItem(cle, valeur);
  } catch {
    // Stockage indisponible : la session ne tient alors que le temps de la page.
  }
}

export class SessionDEssai implements FournisseurDeSession {
  readonly mode = 'essai' as const;
  private persona: string | null = null;
  private readonly abonnes = new Abonnes();

  constructor(private readonly stockage: Storage | null = typeof sessionStorage === 'undefined' ? null : sessionStorage) {}

  demarrer(): Promise<string | null> {
    this.persona = lire(this.stockage, CLE_PERSONA) || null;
    return Promise.resolve(null);
  }

  estConnecte(): boolean {
    return this.persona !== null;
  }

  cle(): string | null {
    return this.persona;
  }

  autorisation(): Promise<string | null> {
    return Promise.resolve(this.persona === null ? null : enteteBasic(this.persona));
  }

  connecter(demande: DemandeDeConnexion = {}): Promise<void> {
    if (!demande.persona) return Promise.reject(new Error('aucun persona choisi'));
    this.definir(demande.persona);
    return Promise.resolve();
  }

  deconnecter(): Promise<void> {
    this.definir(null);
    return Promise.resolve();
  }

  oublier(): void {
    this.definir(null);
  }

  abonner = (ecouteur: () => void): (() => void) => this.abonnes.abonner(ecouteur);

  private definir(persona: string | null): void {
    if (persona === this.persona) return;
    this.persona = persona;
    ecrire(this.stockage, CLE_PERSONA, persona);
    this.abonnes.prevenir();
  }
}
