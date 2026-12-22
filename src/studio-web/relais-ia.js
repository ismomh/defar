// Relais de l'assistant partagé (docs/conception-studio-web.md, section 7) : la clé de l'API reste ici. Un processus de
// projet reçoit l'adresse du relais et un jeton qui ne vaut que pour lui ; il ne voit jamais la clé. Le relais compte la
// dépense par mois et par projet, et refuse un appel qui pourrait dépasser un plafond.
//
// Dépenses en ajout seul dans <donnees>/studio/depenses.ndjson : date, projet, personne, modèle, coût. Jamais un texte.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { coutUsage, TARIFS } from '../assistant/moteurs/api.js';

const CORPS_MAX = 16 * 1024 * 1024;
const SORTIE_MAX = 16000;
const FOURNISSEUR = 'https://api.anthropic.com';
/** Seules clés transmises : ni outil exécuté chez le fournisseur, ni option d'un autre prix. */
const CLES_ADMISES = ['model', 'max_tokens', 'system', 'tools', 'messages', 'output_config', 'fallbacks'];

/** `reglages()` : ceux de l'administrateur, { coupe, plafondMois }. `fournisseur` et `maintenant` : pour les tests. */
export function creerRelais({ donnees, ia, fournisseur = ia?.fournisseur ?? FOURNISSEUR, reglages = () => ({ coupe: false, plafondMois: null }) }, { maintenant = () => new Date() } = {}) {
  const fichier = join(donnees, 'studio', 'depenses.ndjson');
  const jetons = new Map(); // jeton → { projet, occuper }
  const lanceurs = new Map(); // projet → id de la personne qui a lancé la conversation en cours
  const mois = () => maintenant().toISOString().slice(0, 7);
  let compte = { mois: null };

  /** Dépense du mois : relue du fichier au lancement et à chaque nouveau mois. */
  function duMois() {
    if (compte.mois === mois()) return compte;
    compte = { mois: mois(), total: 0, projets: new Map(), engage: 0, engageParProjet: new Map() };
    for (const ligne of existsSync(fichier) ? readFileSync(fichier, 'utf8').split('\n') : []) {
      let d;
      try { d = JSON.parse(ligne); } catch { continue; } // ligne vide, ou coupée par un arrêt
      if (d.date?.startsWith(compte.mois)) ajouter(compte, d.projet, d.cout);
    }
    return compte;
  }
  const ajouter = (c, projet, cout) => { c.total += cout; c.projets.set(projet, (c.projets.get(projet) ?? 0) + cout); };
  const engager = (c, projet, montant) => { c.engage += montant; c.engageParProjet.set(projet, (c.engageParProjet.get(projet) ?? 0) + montant); };

  /** Plafond du mois : celui du serveur est le maximum, l'administrateur peut seulement le baisser. */
  const plafond = () => Math.min(ia.plafondMois, reglages().plafondMois ?? Infinity);

  function depassement(projet, montant) {
    if (reglages().coupe) return 'l\'assistant n\'est pas autorisé dans ce studio';
    const c = duMois();
    if (c.total + c.engage + montant > plafond()) return 'le plafond de dépense du mois est atteint pour ce studio : voyez son administrateur';
    if ((c.projets.get(projet) ?? 0) + (c.engageParProjet.get(projet) ?? 0) + montant > ia.plafondProjet) return 'le plafond de dépense du mois est atteint pour ce projet : voyez l\'administrateur du studio';
    return null;
  }

  async function relayer(req, res) {
    const cle = req.headers['x-api-key'];
    const porteur = typeof cle === 'string' ? jetons.get(cle) : null;
    if (!porteur) return [401, 'jeton inconnu'];
    if (req.method !== 'POST' || req.url !== '/v1/messages') return [404, 'introuvable'];
    const morceaux = [];
    let taille = 0;
    for await (const m of req) { taille += m.length; if (taille > CORPS_MAX) return [413, 'demande trop volumineuse']; morceaux.push(m); }
    let recu;
    try { recu = JSON.parse(Buffer.concat(morceaux).toString('utf8')); } catch { return [400, 'demande illisible']; }
    const corps = { ...Object.fromEntries(CLES_ADMISES.filter((k) => recu?.[k] !== undefined).map((k) => [k, recu[k]])), model: ia.modele, max_tokens: Math.min(SORTIE_MAX, Number(recu?.max_tokens) || SORTIE_MAX) };
    if (Array.isArray(corps.tools) && corps.tools.some((o) => o.type && o.type !== 'custom')) return [400, 'outil non admis'];
    const envoi = JSON.stringify(corps);
    // Prix le plus haut possible de l'appel, engagé avant l'envoi : deux octets par jeton au moins, écriture en cache
    // comprise, et toute la sortie permise. Deux projets qui appellent ensemble ne dépassent donc pas le plafond.
    const majorant = coutUsage(ia.modele, { cache_creation_input_tokens: envoi.length / 2, output_tokens: corps.max_tokens });
    const refus = depassement(porteur.projet, majorant);
    if (refus) return [402, refus];
    const c = compte;
    engager(c, porteur.projet, majorant);
    const liberer = porteur.occuper();
    let cout = majorant; // sans réponse lisible, l'appel est compté au plus haut
    try {
      const abandon = new AbortController();
      // Conversation arrêtée : l'appel l'est aussi.
      res.once('close', () => { if (!res.writableFinished) abandon.abort(); });
      const r = await fetch(`${fournisseur}/v1/messages`, {
        method: 'POST', signal: abandon.signal, body: envoi, redirect: 'error',
        headers: { 'content-type': 'application/json', 'x-api-key': ia.cle, 'anthropic-version': '2023-06-01', ...(req.headers['anthropic-beta'] ? { 'anthropic-beta': req.headers['anthropic-beta'] } : {}) },
      });
      const texte = await r.text();
      if (!r.ok) {
        cout = 0; // un appel refusé n'est pas facturé
        let message = null;
        try { message = JSON.parse(texte).error?.message; } catch { /* page d'erreur d'un intermédiaire */ }
        if (r.status === 401 || r.status === 403) { console.error('assistant : clé refusée par le fournisseur'); message = 'la clé de l\'assistant est refusée : voyez l\'administrateur du studio'; }
        return [r.status, message ?? 'le service de l\'assistant ne répond pas correctement'];
      }
      const rendu = JSON.parse(texte);
      // Un autre modèle peut avoir répondu : le plus cher des deux tarifs est retenu.
      if (rendu.usage) cout = Math.max(coutUsage(ia.modele, rendu.usage), coutUsage(rendu.model, rendu.usage) ?? 0);
      return [200, texte];
    } catch (e) {
      if (e?.cause?.code === 'ECONNREFUSED' || e?.cause?.code === 'ENOTFOUND') cout = 0;
      return [502, 'le service de l\'assistant est injoignable'];
    } finally {
      engager(c, porteur.projet, -majorant);
      if (cout > 0) {
        appendFileSync(fichier, `${JSON.stringify({ date: maintenant().toISOString(), projet: porteur.projet, personne: lanceurs.get(porteur.projet) ?? null, modele: ia.modele, cout: Number(cout.toFixed(6)) })}\n`, { mode: 0o600 });
        if (compte === c) ajouter(c, porteur.projet, cout);
      }
      liberer();
    }
  }

  const serveur = createServer(async (req, res) => {
    let r;
    try { r = await relayer(req, res); } catch (e) { console.error(`assistant : ${e.message}`); r = [500, 'erreur inattendue du relais']; }
    if (res.destroyed) return;
    res.writeHead(r[0], { 'content-type': 'application/json' });
    res.end(r[0] === 200 ? r[1] : JSON.stringify({ error: { message: r[1] } }));
  });
  serveur.requestTimeout = 0;
  let base = null;

  return {
    modele: ia.modele,
    async demarrer() { await new Promise((ok, ko) => { serveur.once('error', ko); serveur.listen(0, '127.0.0.1', ok); }); base = `http://127.0.0.1:${serveur.address().port}`; },
    /** Accès d'un processus de projet : { base, cle, modele } ; `occuper` compte un appel comme du travail en cours. */
    ouvrir(projet, occuper) {
      const cle = randomBytes(24).toString('base64url');
      jetons.set(cle, { projet, occuper });
      return { base, cle, modele: ia.modele };
    },
    fermerAcces(cle) { jetons.delete(cle); },
    noterLanceur(projet, personne) { lanceurs.set(projet, personne); },
    /** Dépense du mois, en USD. */
    depense: (projet = null) => { const c = duMois(); return projet ? c.projets.get(projet) ?? 0 : c.total; },
    parProjet: () => Object.fromEntries(duMois().projets),
    plafond,
    epuise: (projet) => depassement(projet, 0),
    fermer: () => new Promise((ok) => { serveur.close(ok); serveur.closeAllConnections(); }),
  };
}

export const MODELES = Object.keys(TARIFS);
