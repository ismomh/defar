// Accès des agents extérieurs au Studio Web (docs/conception-agents-mcp.md) : qui a connecté quel agent, à quels projets,
// avec quel droit. Rangés à part du registre, dans <donnees>/studio/agents.json, où aucun secret n'est lisible : un jeton
// de renouvellement ou une clé n'y a que son empreinte. Un accès ne donne jamais plus que ce que la personne peut faire :
// les droits se relisent à chaque appel (mcp.js), et un accès retiré ne sert plus dès l'appel suivant.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lireTexte, transaction } from '../ecriture.js';
import { Refus } from './registre.js';

const FORMAT = 'defar-studio-agents/1';
const MINUTE = 60 * 1000;
const JOUR = 24 * 60 * MINUTE;
export const DUREE_JETON = 60 * MINUTE;
/** Un agent qui ne revient pas de trente jours se reconnecte ; une clé vaut quatre-vingt-dix jours en tout. */
export const DUREE_ACCES = 30 * JOUR;
export const DUREE_CLE = 90 * JOUR;
/** Un client peut renouveler deux fois à la fois, ou perdre une réponse : l'ancien jeton sert encore ce temps-là. */
const GRACE = MINUTE;
export const ACCES_MAX = 20;
/** Dernier usage : écrit au plus toutes les cinq minutes. */
const PAS_D_USAGE = 5 * MINUTE;

const empreinte = (secret) => createHash('sha256').update(secret).digest('hex');
const secretNeuf = () => randomBytes(32).toString('base64url');
export const nomDAgent = (v) => String(v ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

export function creerAgents({ donnees }, { maintenant = Date.now, journaliser = () => {} } = {}) {
  const dossier = join(donnees, 'studio');
  const fichier = join(dossier, 'agents.json');
  const analyser = (contenu) => {
    if (contenu === null) return { format: FORMAT, cle: null, acces: {} };
    const c = JSON.parse(contenu);
    if (c.format !== FORMAT) throw new Error(`accès des agents : format inconnu (${c.format})`);
    return c;
  };
  let connu = null; // contenu en mémoire : la passerelle est seule à écrire ce fichier
  const lire = () => (connu ??= analyser(existsSync(fichier) ? readFileSync(fichier, 'utf8') : null));
  const vivant = (a) => a.expire > maintenant();
  const changer = (f) => transaction(dossier, (tx) => {
    const c = analyser(lireTexte(fichier));
    for (const [id, a] of Object.entries(c.acces)) if (!vivant(a)) delete c.acces[id];
    const rendu = f(c);
    tx.ecrire(fichier, `${JSON.stringify(c, null, 2)}\n`);
    connu = c;
    return rendu;
  }, { ecrivain: 'studio web' });

  /** Clé qui signe les jetons d'accès et les identifiants des agents enregistrés ; faite au premier besoin. */
  const cle = () => Buffer.from(lire().cle ?? changer((c) => (c.cle ??= secretNeuf())), 'base64url');
  const signer = (texte) => createHmac('sha256', cle()).update(texte).digest('base64url');
  const signatureBonne = (texte, signature) => { const [a, b] = [Buffer.from(signer(texte)), Buffer.from(String(signature))]; return a.length === b.length && timingSafeEqual(a, b); };

  const lireAcces = (id) => { const { acces } = lire(); return typeof id === 'string' && Object.hasOwn(acces, id) && vivant(acces[id]) ? acces[id] : null; };
  const vue = (id, a) => ({ id, personne: a.personne, nom: a.nom, sorte: a.sorte, hote: a.hote ?? null, projets: a.projets, suivants: a.suivants === true, ecrire: a.ecrire, office: a.ecrire && a.office === true, cree: a.cree, vu: a.vu ?? null, expire: a.expire });

  /** Jeton d'accès : signé et de courte durée, il ne s'écrit nulle part ; l'accès qu'il nomme se relit à chaque appel. */
  function jetonDAcces(id) {
    const corps = `${id}.${(maintenant() + DUREE_JETON).toString(36)}`;
    return `dfa_${corps}.${signer(`acces ${corps}`)}`;
  }
  const jetons = (id, renouvellement) => ({ access_token: jetonDAcces(id), token_type: 'Bearer', expires_in: DUREE_JETON / 1000, refresh_token: renouvellement });

  function ouvrir(donneesDAcces, duree, reste) {
    const id = `a${randomBytes(8).toString('hex')}`;
    changer((c) => {
      if (Object.values(c.acces).filter((a) => a.personne === donneesDAcces.personne).length >= ACCES_MAX) throw new Refus(409, `vous avez déjà ${ACCES_MAX} agents connectés, le maximum : retirez-en un`, 'trop-d-agents');
      c.acces[id] = { ...donneesDAcces, cree: maintenant(), expire: maintenant() + duree, ...reste };
    });
    return id;
  }

  return {
    signer, signatureBonne,

    // ---- Connexion par OAuth (oauth.js)
    connecter({ personne, nom, client, hote, projets, suivants = false, ecrire, office = false }) {
      const secret = secretNeuf();
      const id = ouvrir({ personne, nom, sorte: 'oauth', client, hote, projets, suivants, ecrire, office }, DUREE_ACCES, { jetons: [{ h: empreinte(secret) }] });
      return { id, ...jetons(id, `dfr_${id}_${secret}`) };
    },
    /**
     * Renouvelle les jetons ; chaque jeton de renouvellement sert une fois. Le réemploi d'un ancien, passé la grâce, veut
     * dire qu'il a été copié : l'accès entier est retiré. null : refusé.
     */
    renouveler(jeton, client) {
      const [, id, secret] = /^dfr_(a[0-9a-f]{16})_([\w-]{43})$/.exec(String(jeton)) ?? [];
      const a = id && lireAcces(id);
      if (!a || a.sorte !== 'oauth' || a.client !== client) return null;
      const h = empreinte(secret);
      const suivant = secretNeuf();
      const rendu = changer((c) => {
        const x = c.acces[id];
        const j = x?.jetons.find((y) => y.h === h);
        if (!j) return null;
        if (j.remplace && maintenant() - j.remplace > GRACE) { delete c.acces[id]; return 'copie'; }
        j.remplace ??= maintenant();
        x.jetons = [...x.jetons.slice(-50), { h: empreinte(suivant) }];
        x.expire = maintenant() + DUREE_ACCES;
        return 'bon';
      });
      if (rendu === 'copie') journaliser('agent-retire', { par: null, agent: a.nom, personne: a.personne, raison: 'jeton réutilisé' });
      return rendu === 'bon' ? jetons(id, `dfr_${id}_${suivant}`) : null;
    },
    /** Révocation demandée par l'agent lui-même (RFC 7009), avec l'un de ses jetons. Rend l'accès retiré, ou null. */
    revoquer(jeton) {
      const id = this.reconnaitre(jeton)?.id ?? (() => {
        const [, x, secret] = /^dfr_(a[0-9a-f]{16})_([\w-]{43})$/.exec(String(jeton)) ?? [];
        return x && lireAcces(x)?.jetons?.some((j) => j.h === empreinte(secret)) ? x : null;
      })();
      return id ? this.retirer(id) : null;
    },

    // ---- Clé personnelle, pour un agent qui ne sait pas se connecter par OAuth
    creerCle({ personne, nom, projets, suivants = false, ecrire, office = false }) {
      const secret = secretNeuf();
      const id = ouvrir({ personne, nom, sorte: 'cle', projets, suivants, ecrire, office }, DUREE_CLE, { h: empreinte(secret) });
      return { id, cle: `dfk_${id}_${secret}`, jusqua: maintenant() + DUREE_CLE };
    },

    /** Accès que désigne un jeton d'accès ou une clé, ou null. */
    reconnaitre(jeton) {
      let m = /^dfa_((a[0-9a-f]{16})\.([0-9a-z]{1,12}))\.([\w-]{43})$/.exec(String(jeton));
      if (m) {
        if (!signatureBonne(`acces ${m[1]}`, m[4]) || parseInt(m[3], 36) <= maintenant()) return null;
        const a = lireAcces(m[2]);
        return a?.sorte === 'oauth' ? vue(m[2], a) : null;
      }
      m = /^dfk_(a[0-9a-f]{16})_([\w-]{43})$/.exec(String(jeton));
      const a = m && lireAcces(m[1]);
      return a?.sorte === 'cle' && timingSafeEqual(Buffer.from(a.h), Buffer.from(empreinte(m[2]))) ? vue(m[1], a) : null;
    },
    noterUsage(id) {
      const a = lireAcces(id);
      if (a && maintenant() - (a.vu ?? 0) > PAS_D_USAGE) changer((c) => { if (c.acces[id]) c.acces[id].vu = maintenant(); });
    },

    // ---- Gestion
    acces: (id) => { const a = lireAcces(id); return a ? vue(id, a) : null; },
    /** Accès d'une personne, ou de toutes, les plus récents d'abord. */
    lister: (personne = null) => Object.entries(lire().acces).filter(([, a]) => vivant(a) && (!personne || a.personne === personne)).map(([id, a]) => vue(id, a)).sort((a, b) => b.cree - a.cree),
    modifier(id, { projets, suivants = false, ecrire, office = false }) { changer((c) => { if (c.acces[id]) Object.assign(c.acces[id], { projets, suivants, ecrire, office }); }); },
    /** Projet que cette personne vient de créer : il s'ouvre aux agents pour lesquels elle l'a demandé d'avance (`suivants`). */
    ouvrirLeNouveau(personne, projet) {
      if (this.lister(personne).some((a) => a.suivants)) changer((c) => { for (const a of Object.values(c.acces)) if (a.personne === personne && a.suivants && !a.projets.includes(projet)) a.projets.push(projet); });
    },
    retirer(id) {
      const a = lireAcces(id);
      if (a) changer((c) => { delete c.acces[id]; });
      return a ? vue(id, a) : null;
    },
    /** Personne écartée du studio : tous ses accès partent avec elle. */
    retirerTout(personne) { if (this.lister(personne).length) changer((c) => { for (const [id, a] of Object.entries(c.acces)) if (a.personne === personne) delete c.acces[id]; }); },
  };
}
