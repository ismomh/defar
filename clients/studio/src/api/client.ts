// Appels au serveur du studio (src/studio/serveur.js), et à celui du Studio Web (src/studio-web/) quand la page en vient.
// Le jeton de l'adresse part dans chaque requête ; une session expirée ou un studio muet met la requête en attente au
// lieu de la perdre (cadre/seance.tsx pose ces deux gestes).
import { DOSSIER_NOUVEAU } from '../../../../src/studio/refonte.js';

export const JETON = new URLSearchParams(location.search).get('jeton') ?? '';

/** Chemin du projet : « / » en local, « /p/<projet>/ » dans le Studio Web ; le client est servi dans un sous-dossier. */
export const CHEMIN = location.pathname.replace(/[^/]*$/, '').replace(new RegExp(`${DOSSIER_NOUVEAU}$`), '');
export const adresseApi = (chemin: string) => `${CHEMIN.slice(0, -1)}${chemin}`;
/** Projet du Studio Web ouvert par cette page, ou null dans le studio local. */
export const PROJET_WEB = /^\/p\/([a-z0-9-]+)\/$/.exec(CHEMIN)?.[1] ?? null;

export class ErreurApi extends Error {
  constructor(message: string, readonly status: number, readonly code: string | null, readonly indice: string | null, readonly donnees: Record<string, any>) {
    super(message);
  }
}

/** Gestes de la session, posés par le Studio Web ; absents en local, où la réponse est rendue telle quelle. */
export const seance: { reprendre?: () => Promise<void>; attendre?: () => Promise<void>; retirer?: () => void } = {};

/** Statuts d'un intermédiaire dont le serveur ne répond pas : mandataire, ou Cloudflare (520 à 530). */
const intermediaire = (statut: number) => (statut >= 502 && statut <= 504) || (statut >= 520 && statut <= 530);

/** Requête que l'on refait sans savoir si le studio l'avait reçue : une lecture, un ticket, une saisie gardée par son empreinte. */
function sansRisque(adresse: string, { method = 'GET', body }: RequestInit) {
  return method === 'GET' || adresse.endsWith('/api/flux/ticket') || (adresse.endsWith('/api/saisies') && typeof body === 'string' && Boolean(JSON.parse(body).empreinteElement));
}

/** Requête à une adresse du serveur. Refusée faute de session, elle n'a rien fait : elle repart après la reconnexion. */
export async function demander(adresse: string, options: RequestInit = {}): Promise<Response> {
  for (let pannes = 0; ;) {
    let r: Response | null = null;
    try { r = await fetch(adresse, { ...options, headers: { 'x-defar-jeton': JETON, ...options.headers } }); } catch (e) {
      if (!seance.attendre || (e as Error).name === 'AbortError') throw e;
    }
    // Aucune réponse, ou celle du mandataire à la place du studio, qui répond toujours en JSON à cette page.
    if (!r || (seance.attendre && intermediaire(r.status) && !/json/.test(r.headers.get('content-type') ?? ''))) {
      const retour = seance.attendre!();
      pannes += 1;
      if (!sansRisque(adresse, options) || pannes > 3) throw new Error('le studio n\'a pas répondu : vérifiez si l\'action a eu lieu avant de la refaire');
      await retour;
      continue;
    }
    if ((r.status !== 401 && r.status !== 404) || !seance.reprendre) return r;
    const { code } = await r.clone().json().catch(() => ({ code: null }));
    if (code === 'projet-introuvable') seance.retirer?.();
    if (code !== 'session-terminee') return r;
    await seance.reprendre();
  }
}

async function lire(r: Response) {
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErreurApi(donnees.erreur ?? `erreur ${r.status}`, r.status, donnees.code ?? null, donnees.indice ?? null, donnees);
  return donnees;
}
const avecCorps = (methode: string, corps: unknown): RequestInit => ({
  method: methode,
  ...(corps !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) } : {}),
});

/** Route de l'API du projet ouvert (/api/…). */
export const appeler = async <T = any>(methode: string, chemin: string, corps?: unknown, signal?: AbortSignal): Promise<T> => lire(await demander(adresseApi(chemin), { ...avecCorps(methode, corps), signal }));
/** Route propre au Studio Web (/studio/…), hors du projet. */
export const appelerStudio = async <T = any>(methode: string, adresse: string, corps?: unknown): Promise<T> => lire(await demander(adresse, avecCorps(methode, corps)));

/** Lecture conditionnelle : la réponse d'avant, si le serveur dit qu'elle n'a pas changé (ETag, 304). */
export async function lireSiChange<T extends { empreinte?: string }>(chemin: string, avant: T | undefined, etag: string | undefined, signal?: AbortSignal): Promise<{ donnees: T; etag: string | undefined }> {
  const r = await demander(adresseApi(chemin), { headers: avant && etag ? { 'if-none-match': etag } : {}, cache: 'no-store', signal });
  if (r.status === 304 && avant) return { donnees: avant, etag };
  return { donnees: await lire(r), etag: r.headers.get('etag') ?? undefined };
}

/** Dépôt d'un fichier (POST /api/ressources, multipart). */
export const deposer = async <T = any>(corps: FormData): Promise<T> => lire(await demander(adresseApi('/api/ressources'), { method: 'POST', body: corps }));

/** Fichier rendu par une route, enregistré par le navigateur ; rend son nom. */
export async function telecharger(adresse: string, defaut: string, options?: RequestInit): Promise<string> {
  const r = await demander(adresse, options);
  if (!r.ok) await lire(r);
  const nom = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? defaut;
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(await r.blob());
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 60_000);
  return nom;
}
