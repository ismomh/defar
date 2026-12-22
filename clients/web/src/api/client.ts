// Accès HTTP à l'API d'une application defar (docs/contrat-api.md) : même origine, préfixe /api.
// Toute erreur devient une ErreurApi qui porte le problème RFC 9457 rendu par le serveur.
import type { ErreurDeChamp, ProblemeJson } from './types';

const TITRES_PAR_STATUT: Record<number, string> = {
  0: 'Serveur injoignable',
  400: 'Requête invalide',
  401: 'Authentification requise',
  403: 'Action non autorisée',
  404: 'Introuvable',
  409: 'État incompatible',
  413: 'Fichier trop volumineux',
  422: 'Données invalides',
  500: 'Erreur inattendue',
  502: 'Application indisponible',
  503: 'Application indisponible',
  504: 'Application indisponible',
};

const DETAILS_PAR_STATUT: Record<number, string> = {
  0: 'Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.',
  401: 'Votre session a expiré : reconnectez-vous.',
  403: "Vous n'avez pas le droit de faire cette action.",
  404: "L'élément demandé n'existe pas ou ne vous est pas visible.",
  413: 'Le fichier envoyé dépasse la taille admise.',
  // Réponses du mandataire HTTPS, sans problème JSON, pendant un redémarrage ou une mise à jour.
  502: "L'application redémarre ou est en maintenance. Réessayez dans quelques instants.",
  503: "L'application redémarre ou est en maintenance. Réessayez dans quelques instants.",
  504: "L'application met trop de temps à répondre. Réessayez dans quelques instants.",
};

/** Erreur rendue par l'API : statut HTTP, code du contrat, message affichable et erreurs par champ. */
export class ErreurApi extends Error {
  readonly status: number;
  readonly code: string;
  readonly titre: string;
  readonly erreurs: ErreurDeChamp[];
  /** Le problème tel que servi : un refus peut porter des propriétés à lui (lot, écarts du plan). */
  readonly probleme: ProblemeJson;

  constructor(status: number, probleme: ProblemeJson = {}) {
    const message = probleme.detail || DETAILS_PAR_STATUT[status] || probleme.title || `Le serveur a répondu ${status}.`;
    // Panne : la référence mène l'exploitant à la ligne de journal de cette requête (docs/contrat-api.md, « Erreurs »).
    super(status >= 500 && probleme.requestId ? `${message.replace(/[\s.]+$/, '')}. Référence à communiquer : ${probleme.requestId}` : message);
    this.name = 'ErreurApi';
    this.status = status;
    this.code = probleme.code ?? (status === 0 ? 'network' : `http-${status}`);
    this.titre = probleme.title ?? TITRES_PAR_STATUT[status] ?? 'Erreur';
    this.erreurs = Array.isArray(probleme.errors) ? probleme.errors : [];
    this.probleme = probleme;
  }

  /** Message en français, affichable tel quel. */
  get detail(): string {
    return this.message;
  }
}

export const estErreurApi = (e: unknown): e is ErreurApi => e instanceof ErreurApi;

export type ValeurDeRequete = string | number | boolean | null | undefined;

export interface OptionsDAppel {
  requete?: Record<string, ValeurDeRequete>;
  /** Corps JSON. */
  corps?: unknown;
  /** Corps multipart (dépôt de fichier). */
  formulaire?: FormData;
  signal?: AbortSignal;
  /** Rend le contenu brut (fichier) au lieu de lire du JSON. */
  brut?: boolean;
  /** Rend le contenu brut et le nom que lui donne le serveur (en-tête Content-Disposition). */
  nomme?: boolean;
  /** Appel anonyme : aucun en-tête d'authentification. */
  anonyme?: boolean;
}

export interface OptionsDuClient {
  /** Préfixe de l'API (par défaut /api, sur l'origine de la page). */
  base?: string;
  /** Valeur de l'en-tête Authorization, ou null quand personne n'est connecté. */
  autorisation?: () => Promise<string | null> | string | null;
  /** Appelé quand le serveur répond 401 à un appel authentifié : la session n'est plus valable. */
  surSessionPerdue?: () => void;
  /** Remplace fetch (tests). */
  fetch?: typeof fetch;
}

/** Chaîne de requête : les valeurs absentes ou vides ne sont pas envoyées. */
export function chaineDeRequete(requete: Record<string, ValeurDeRequete> = {}): string {
  const parametres = new URLSearchParams();
  for (const [nom, valeur] of Object.entries(requete)) {
    if (valeur === undefined || valeur === null || valeur === '') continue;
    parametres.set(nom, String(valeur));
  }
  const texte = parametres.toString();
  return texte ? `?${texte}` : '';
}

export class ClientHttp {
  private readonly base: string;
  private readonly autorisation: NonNullable<OptionsDuClient['autorisation']>;
  private readonly surSessionPerdue: () => void;
  private readonly fetchInjecte: typeof fetch | undefined;

  constructor(options: OptionsDuClient = {}) {
    this.base = (options.base ?? '/api').replace(/\/+$/, '');
    this.autorisation = options.autorisation ?? (() => null);
    this.surSessionPerdue = options.surSessionPerdue ?? (() => undefined);
    this.fetchInjecte = options.fetch;
  }

  /** Adresse complète d'un chemin de l'API (« /data/… »). */
  adresse(chemin: string, requete?: Record<string, ValeurDeRequete>): string {
    return `${this.base}${chemin.startsWith('/') ? chemin : `/${chemin}`}${chaineDeRequete(requete)}`;
  }

  async appeler<T>(methode: string, chemin: string, options: OptionsDAppel = {}): Promise<T> {
    const entetes: Record<string, string> = { accept: 'application/json' };
    const autorisation = options.anonyme ? null : await this.autorisation();
    if (autorisation) entetes.authorization = autorisation;
    let corps: BodyInit | undefined;
    if (options.formulaire) corps = options.formulaire;
    else if (options.corps !== undefined) {
      entetes['content-type'] = 'application/json';
      corps = JSON.stringify(options.corps);
    }

    let reponse: Response;
    try {
      const appel = this.fetchInjecte ?? globalThis.fetch;
      reponse = await appel(this.adresse(chemin, options.requete), { method: methode, headers: entetes, body: corps, signal: options.signal });
    } catch (e) {
      // Un appel annulé (changement de page, nouvelle saisie) n'est pas une panne.
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      if ((e as { name?: string } | null)?.name === 'AbortError') throw e;
      throw new ErreurApi(0);
    }

    if (!reponse.ok) {
      const probleme = await lireProbleme(reponse);
      if (reponse.status === 401 && autorisation) this.surSessionPerdue();
      throw new ErreurApi(reponse.status, probleme);
    }
    if (options.nomme) return { contenu: await reponse.blob(), nom: nomDuFichier(reponse.headers.get('content-disposition')) } as T;
    if (options.brut) return (await reponse.blob()) as T;
    if (reponse.status === 204) return undefined as T;
    const texte = await reponse.text();
    if (texte === '') return undefined as T;
    try {
      return JSON.parse(texte) as T;
    } catch {
      throw new ErreurApi(reponse.status, { code: 'bad-response', title: 'Réponse illisible', detail: "La réponse du serveur n'est pas lisible." });
    }
  }

  get<T>(chemin: string, requete?: Record<string, ValeurDeRequete>, signal?: AbortSignal): Promise<T> {
    return this.appeler<T>('GET', chemin, { requete, signal });
  }

  post<T>(chemin: string, corps?: unknown, signal?: AbortSignal): Promise<T> {
    return this.appeler<T>('POST', chemin, { corps, signal });
  }

  patch<T>(chemin: string, corps: unknown): Promise<T> {
    return this.appeler<T>('PATCH', chemin, { corps });
  }

  supprimer(chemin: string): Promise<void> {
    return this.appeler<void>('DELETE', chemin);
  }
}

/** Nom d'un fichier dans Content-Disposition : la forme encodée (filename*) l'emporte sur la forme simple. */
export function nomDuFichier(entete: string | null): string | null {
  const encode = /filename\*=UTF-8''([^;]+)/i.exec(entete ?? '')?.[1];
  if (encode) {
    try {
      return decodeURIComponent(encode.trim());
    } catch {
      return null;
    }
  }
  return /filename="([^"]+)"/i.exec(entete ?? '')?.[1] ?? null;
}

async function lireProbleme(reponse: Response): Promise<ProblemeJson> {
  try {
    const texte = await reponse.text();
    if (!texte) return {};
    const json: unknown = JSON.parse(texte);
    return json !== null && typeof json === 'object' && !Array.isArray(json) ? (json as ProblemeJson) : {};
  } catch {
    return {};
  }
}
