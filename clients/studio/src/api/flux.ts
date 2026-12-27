// Flux poussé (GET /api/flux, Server-Sent Events) : la page échange son jeton contre un ticket à usage unique, puis relit
// ce que chaque événement périme. Si le flux tombe, elle se reconnecte (attente croissante, un ticket à chaque fois) et,
// en attendant, relit lentement tout ce qui est à l'écran.
import { ajouterQuestions } from '../../../../src/assistant/questions.js';
import { creerMagasin } from '../magasin';
import { adresseApi, appeler, ErreurApi } from './client';
import { liaison, lireContexte, message, perimerLecture, web } from './etat';
import { clientRequetes, CLES, perimer } from './requetes';
import { enVol, estPropre } from './saisies';
import type { Main, Personne } from './types';

const REPLI = 5000;
const flux = { source: null as EventSource | null, essais: 0, battement: 15_000, reconnexion: 0, repli: 0, silence: 0 };

/** Ce que la reprise ou la fin de la main d'une autre personne donne à dire (cadre/Avis.tsx). */
export interface AvisMain { sorte: 'reprise' | 'libre'; qui: Personne; le?: string; cause?: string }
export const avisMain = creerMagasin<AvisMain | null>(null);

/** Une session expirée ou une panne est à l'écran : le repli n'insiste pas. */
export const suspendu = { depuis: null as string | null };

function surMain({ cause, main, de, demande }: { cause: string; main: Main | null; de?: Personne; demande?: any }) {
  perimerLecture();
  const w = web.lire();
  if (!w) return;
  const jeLAvais = de?.id === w.moi.id;
  if (cause === 'reprise' && jeLAvais && main) avisMain.poser({ sorte: 'reprise', qui: main, le: main.depuis });
  // Une demande de publication en attente ne s'accompagne pas d'une offre de prendre la main : cela l'annulerait.
  else if (!main && !demande && !jeLAvais && de) avisMain.poser({ sorte: 'libre', qui: de, cause });
  else if (!main || main.id === w.moi.id) avisMain.poser(null);
  web.poser({ ...w, main, demande });
}

let rang: { id: string; n: number } | null = null;
function surConversation(d: any) {
  const relire = () => clientRequetes.invalidateQueries({ queryKey: CLES.conversation });
  if (d.type === 'debut' || d.type === 'fin') { rang = null; void relire(); void perimer([CLES.index]); return; }
  const c = clientRequetes.getQueryData<any>(CLES.conversation)?.conversation;
  if (!c || c.id !== d.id) { void relire(); return; }
  let suite = c;
  if (d.type === 'progression') {
    // Un événement manqué (rang inattendu) : la conversation est relue entière.
    const manque = rang?.id === d.id && d.rang !== rang!.n + 1;
    rang = { id: d.id, n: d.rang };
    if (manque) { void relire(); return; }
    suite = { ...c, evenements: [...(c.evenements ?? []), d.evenement].slice(-400), cout: d.cout ?? c.cout };
  } else if (d.type === 'questions') suite = { ...c, questions: ajouterQuestions(c.questions ?? [], d.questions) };
  else if (d.type === 'propositions') { suite = { ...c, propositions: d.propositions }; void clientRequetes.invalidateQueries({ queryKey: CLES.propositions }); }
  clientRequetes.setQueryData(CLES.conversation, (avant: any) => ({ ...avant, conversation: suite }));
}

// Un événement arrivé avant la réponse de l'écriture de cette page attend cette réponse : il est ignoré s'il la porte.
const enSuspens: any[] = [];
enVol.apres = () => { if (enSuspens.splice(0).some((d) => !estPropre(d))) void perimer(); };
function surEcriture(d: any) {
  if (estPropre(d)) return;
  if (enVol.n > 0 && (d.ecritures?.length || d.ecriture)) { enSuspens.push(d); return; }
  void perimer();
}

function surveillerSilence() {
  window.clearTimeout(flux.silence);
  // Plus rien, pas même le battement, pendant trois battements : la liaison est morte sans l'avoir dit.
  flux.silence = window.setTimeout(() => { flux.source?.close(); tombe(); }, flux.battement * 3);
}
function demarrerRepli() {
  if (flux.repli) return;
  flux.repli = window.setInterval(() => { if (!suspendu.depuis && !web.lire()?.retire) void perimer(); }, REPLI);
}
const arreterRepli = () => { window.clearInterval(flux.repli); flux.repli = 0; };

export async function ouvrirFlux(): Promise<void> {
  window.clearTimeout(flux.reconnexion);
  flux.reconnexion = 0;
  let ticket: string;
  try { ({ ticket } = await appeler('POST', '/api/flux/ticket', {})); } catch (e) { tombe(e instanceof ErreurApi && e.status === 401); return; }
  const source = new EventSource(adresseApi(`/api/flux?ticket=${encodeURIComponent(ticket)}`));
  flux.source = source;
  const ecouter = (type: string, f: (d: any) => void) => source.addEventListener(type, (m) => {
    surveillerSilence();
    let d: any;
    try { d = JSON.parse((m as MessageEvent).data); } catch { return; }
    f(d);
  });
  ecouter('bonjour', (d) => {
    const rattraper = flux.essais > 0 || liaison.lire() !== 'fermé';
    flux.essais = 0;
    if (d.battement) flux.battement = d.battement;
    arreterRepli();
    if (web.lire()) lireContexte().catch(() => {});
    // Ce qui a changé avant l'abonnement n'est poussé à personne : à une reconnexion, tout est relu ; au premier
    // chargement, le projet suffit (son empreinte dit si le modèle a bougé depuis la première lecture).
    if (rattraper) void perimer(); else void verifierEmpreinte();
    liaison.poser('ouvert');
  });
  ecouter('main', surMain);
  ecouter('contexte', () => { lireContexte().catch(() => {}); void clientRequetes.invalidateQueries({ queryKey: ['web'] }); });
  ecouter('battement', () => {});
  ecouter('conversation', surConversation);
  ecouter('propositions', () => { void clientRequetes.invalidateQueries({ predicate: (q) => ['propositions', 'proposition', 'projet'].includes(String(q.queryKey[0])) }); });
  ecouter('brouillon', surEcriture);
  ecouter('projet', surEcriture);
  ecouter('bon', () => { void clientRequetes.invalidateQueries({ predicate: (q) => ['bon', 'projet'].includes(String(q.queryKey[0])) }); });
  ecouter('fin', () => { source.close(); tombe(); });
  // Le ticket ne vaut qu'une fois : la reconnexion d'EventSource échouerait, on la fait nous-mêmes.
  source.onerror = () => { if (flux.source === source) { source.close(); tombe(); } };
}

async function verifierEmpreinte() {
  const avant = clientRequetes.getQueryData<any>(CLES.projet)?.empreinte;
  await clientRequetes.invalidateQueries({ queryKey: CLES.projet });
  if (avant && clientRequetes.getQueryData<any>(CLES.projet)?.empreinte !== avant) void perimer([CLES.projet]);
}

/** Le flux est tombé : relecture lente, et reconnexion après une attente croissante. */
function tombe(definitif = false) {
  window.clearTimeout(flux.silence);
  flux.source = null;
  if (web.lire()?.retire) { arreterRepli(); liaison.poser('fermé'); return; }
  if (definitif) {
    // Le jeton n'est plus reconnu : le studio a été relancé. Inutile d'insister.
    arreterRepli();
    liaison.poser('périmé');
    message.poser({ ton: 'erreur', titre: 'Studio relancé ou adresse périmée', texte: 'Ouvrez la nouvelle adresse affichée au lancement du studio.' });
    return;
  }
  liaison.poser('repli');
  demarrerRepli();
  if (flux.reconnexion) return;
  const attente = Math.min(30_000, 1000 * 2 ** flux.essais);
  flux.essais += 1;
  flux.reconnexion = window.setTimeout(ouvrirFlux, attente);
}
