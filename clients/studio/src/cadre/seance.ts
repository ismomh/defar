// Session du Studio Web : expirée, elle se reprend sur place sans perdre la saisie ; un studio muet est attendu, et la
// requête repart à son retour (api/client.ts). Sans effet dans le studio local, qui n'a pas de session.
import { appelerStudio, CHEMIN, JETON, PROJET_WEB, seance } from '../api/client';
import { adresseProjetWeb, lireContexte, web } from '../api/etat';
import { suspendu } from '../api/flux';
import { clientRequetes, CLES } from '../api/requetes';
import { retrouverGardee } from '../api/saisies';
import type { Personne, Projet } from '../api/types';
import { creerMagasin } from '../magasin';
import { PAGES, route } from './route';

export interface EtatSeance { expiree: boolean; panne: boolean; revenue: 'session' | 'panne' | null }
export const etatSeance = creerMagasin<EtatSeance>({ expiree: false, panne: false, revenue: null });
const poser = (p: Partial<EtatSeance>) => { etatSeance.poser((e) => ({ ...e, ...p })); const e = etatSeance.lire(); suspendu.depuis = e.expiree ? 'session' : e.panne ? 'panne' : null; };

const entetes = { 'x-defar-jeton': JETON };
const lireMoi = async (): Promise<Personne | null> => { const r = await fetch('/studio/moi', { headers: entetes }); return r.ok ? r.json() : null; };

interface Attente { promesse: Promise<void>; tenir: () => void }
const attendre = (): Attente => { let tenir!: () => void; return { promesse: new Promise<void>((ok) => { tenir = ok; }), tenir }; };
let session: Attente | null = null;
let panne: (Attente & { horloge: number }) | null = null;

/** Où l'on est, gardé dans l'onglet et au serveur (« Reprendre où vous en étiez »). */
function retenirOuLOnEst() {
  const w = web.lire();
  const projet = clientRequetes.getQueryData<Projet>(CLES.projet);
  if (!w || !projet) return;
  const fiche = document.querySelector<HTMLElement>('[data-titre-fiche]')?.dataset.titreFiche;
  const page = [PAGES[route.lire().vue], fiche].filter(Boolean).join(' › ');
  try { sessionStorage.setItem('defar-ou', JSON.stringify({ projet: CHEMIN, ou: `${projet.app.label} › ${page}`, identifiant: w.moi.identifiant })); } catch { /* stockage refusé */ }
  fetch(`${adresseProjetWeb()}/position`, { method: 'POST', keepalive: true, headers: { ...entetes, 'content-type': 'application/json' }, body: JSON.stringify({ ancre: location.hash, ou: page }) }).catch(() => {});
}

/** Prépare la page d'un projet du Studio Web, avant le premier dessin. */
export async function demarrerSeance() {
  if (!PROJET_WEB) return;
  seance.reprendre = () => { if (!session) { session = attendre(); poser({ expiree: true, revenue: null }); } return session.promesse; };
  seance.attendre = () => { if (!panne) { panne = { ...attendre(), horloge: 0 }; void essayerDeNouveau(); } return panne.promesse; };
  seance.retirer = () => web.poser((w) => (w && !w.retire ? { ...w, retire: true, main: null } : w));
  addEventListener('pagehide', retenirOuLOnEst);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') retenirOuLOnEst(); });
  // Reconnectée dans un autre onglet : la page le voit en revenant au premier plan.
  addEventListener('focus', async () => { if (session && (await lireMoi().catch(() => null))?.id === web.lire()?.moi.id) reconnectee(); });
  const moi = await lireMoi().catch(() => null);
  if (!moi) return;
  await lireContexte(moi).catch(() => {});
  retrouverGardee(PROJET_WEB, moi.id);
}

function reconnectee() {
  const s = session;
  session = null;
  poser({ expiree: false, revenue: 'session' });
  s?.tenir();
  // Le studio vient de répondre : ce qu'une panne retenait encore repart sans attendre le prochain essai.
  void essayerDeNouveau();
}

/** Se reconnecte sur place. Rend null si c'est fait, sinon ce qu'il faut dire. */
export async function seReconnecter(motDePasse: string): Promise<{ texte: string; attente?: number } | null> {
  const moi = web.lire()!.moi;
  let corps: any = {};
  let ok = false;
  try {
    const r = await fetch('/studio/reconnexion', { method: 'POST', headers: { ...entetes, 'content-type': 'application/json' }, body: JSON.stringify({ identifiant: moi.identifiant, motDePasse }) });
    ok = r.ok;
    corps = await r.json();
  } catch { /* dit plus bas */ }
  if (!session) return null;
  if (ok && corps.id === moi.id) { reconnectee(); return null; }
  if (corps.attente) return { texte: 'Trop d\'essais.', attente: corps.attente };
  return { texte: corps.code === 'mot-de-passe-refuse' ? 'Mot de passe incorrect.' : 'La connexion n\'a pas abouti. Réessayez dans un instant.' };
}

const ESSAI = 10_000;
/** Le studio répond-il ? Sinon, le dire et réessayer. Une coupure d'un instant ne montre rien. */
export async function essayerDeNouveau() {
  const p = panne;
  if (!p) return;
  window.clearTimeout(p.horloge);
  const la = await fetch('/sante', { cache: 'no-store', signal: AbortSignal.timeout(ESSAI) }).then((r) => r.ok, () => false);
  if (panne !== p) return;
  if (la) { panne = null; poser((({ panne: dite, revenue }) => ({ panne: false, revenue: revenue ?? (dite ? 'panne' as const : null) }))(etatSeance.lire())); p.tenir(); return; }
  window.clearTimeout(p.horloge);
  p.horloge = window.setTimeout(essayerDeNouveau, ESSAI);
  if (!etatSeance.lire().panne) poser({ panne: true, revenue: null });
}

export async function seDeconnecter() {
  const { url } = await appelerStudio('POST', '/studio/deconnexion', {});
  try { sessionStorage.removeItem('defar-ou'); } catch { /* stockage refusé */ }
  location.assign(url);
}
