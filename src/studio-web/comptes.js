// Comptes du studio (W2) : mot de passe choisi par la personne, sur un lien d'invitation à usage unique que
// l'administrateur lui transmet. Aucun service de courriel n'est nécessaire. Rangés à part du registre
// (<donnees>/studio/comptes.json) : seules une empreinte scrypt salée du mot de passe et l'empreinte du lien y sont.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { lireTexte, transaction } from '../ecriture.js';
import { Refus } from './registre.js';

const FORMAT = 'defar-studio-comptes/1';
const MINUTE = 60 * 1000;
export const DUREE_INVITATION = 7 * 24 * 60 * MINUTE;
export const LONGUEUR_MIN = 12;
const LONGUEUR_MAX = 200;
/** Coût de scrypt : 64 Mio et deux passes, l'un des réglages recommandés par l'OWASP. Écrit avec chaque empreinte. */
const COUT = { N: 2 ** 16, r: 8, p: 2 };
const ESSAIS = 5;
const ATTENTE_MAX = 15 * MINUTE;
const OUBLI = 60 * MINUTE;
const CALCULS = 2;
const FILE_MAX = 20;

const calculer = promisify(scrypt);
const empreinteDuLien = (secret) => createHash('sha256').update(secret).digest('hex');
const normaliser = (motDePasse) => motDePasse.normalize('NFKC');

/** Refus d'un mot de passe trop facile à deviner, avec la raison ; null s'il convient. */
export function defautDuMotDePasse(motDePasse, { identifiant = '', nom = '' } = {}) {
  if (typeof motDePasse !== 'string') return 'un mot de passe est attendu';
  const lettres = [...normaliser(motDePasse)];
  if (lettres.length < LONGUEUR_MIN) return `${LONGUEUR_MIN} caractères au moins : une phrase de quelques mots convient bien`;
  if (lettres.length > LONGUEUR_MAX) return `${LONGUEUR_MAX} caractères au plus`;
  if (new Set(lettres).size < 6) return 'trop peu de caractères différents';
  const bas = motDePasse.toLowerCase();
  const connus = [identifiant.split('@')[0], ...nom.split(/\s+/)].map((m) => m.toLowerCase()).filter((m) => m.length >= 4);
  if (connus.some((m) => bas.includes(m))) return 'il ne doit contenir ni votre nom ni votre identifiant';
  if (/^(0?123456789|azerty|qwerty|motdepasse|password)/.test(bas)) return 'trop facile à deviner';
  return null;
}

export function creerComptes({ donnees }, { maintenant = Date.now } = {}) {
  const dossier = join(donnees, 'studio');
  const fichier = join(dossier, 'comptes.json');
  const analyser = (contenu) => {
    if (contenu === null) return { format: FORMAT, motsDePasse: {}, invitations: {} };
    const c = JSON.parse(contenu);
    if (c.format !== FORMAT) throw new Error(`comptes du studio : format inconnu (${c.format})`);
    return c;
  };
  const lire = () => analyser(existsSync(fichier) ? readFileSync(fichier, 'utf8') : null);
  const changer = (f) => transaction(dossier, (tx) => {
    const c = analyser(lireTexte(fichier));
    const rendu = f(c);
    tx.ecrire(fichier, `${JSON.stringify(c, null, 2)}\n`);
    return rendu;
  }, { ecrivain: 'studio web' });

  // Un calcul prend 64 Mio : deux à la fois, une file bornée, pour qu'une rafale d'essais n'épuise pas le serveur.
  let enCours = 0;
  const file = [];
  async function empreinte(motDePasse, sel, { N, r, p }) {
    if (enCours >= CALCULS) {
      if (file.length >= FILE_MAX) throw new Refus(503, 'trop de connexions en même temps : réessayez dans un instant', 'connexions-trop-nombreuses');
      await new Promise((ok) => { file.push(ok); });
    } else enCours += 1;
    try { return await calculer(normaliser(motDePasse), sel, 32, { N, r, p, maxmem: 256 * N * r }); } finally {
      // La place passe au suivant de la file, sans être rendue.
      const suivant = file.shift();
      if (suivant) suivant(); else enCours -= 1;
    }
  }
  async function hacher(motDePasse) {
    const sel = randomBytes(16);
    return { ...COUT, sel: sel.toString('base64'), empreinte: (await empreinte(motDePasse, sel, COUT)).toString('base64'), change: new Date(maintenant()).toISOString() };
  }
  const LEURRE = { ...COUT, sel: randomBytes(16).toString('base64'), empreinte: randomBytes(32).toString('base64') };

  const cleDe = (identifiant) => String(identifiant).trim().toLowerCase().slice(0, 200);
  // Essais manqués, par identifiant tapé (connu ou non : la réponse ne dit pas lequel existe).
  const manques = new Map();
  /** Compte l'essai avant le calcul : des essais lancés ensemble ne passent pas entre les mailles. */
  function compterEssai(cle) {
    const t = maintenant();
    for (const [k, m] of manques) if (t - m.dernier > OUBLI) manques.delete(k);
    const m = manques.get(cle) ?? { n: 0, jusqua: 0 };
    if (m.jusqua > t) throw new Refus(429, `trop d'essais : réessayez dans ${Math.ceil((m.jusqua - t) / MINUTE)} min`, 'trop-d-essais');
    m.n += 1;
    m.dernier = t;
    if (m.n >= ESSAIS) m.jusqua = t + Math.min(ATTENTE_MAX, 2 ** (m.n - ESSAIS) * MINUTE);
    manques.set(cle, m);
  }

  /** Durée (ms) avant le prochain essai permis de cet identifiant, connu ou non ; 0 s'il peut essayer. */
  const attente = (identifiant) => Math.max(0, (manques.get(cleDe(identifiant))?.jusqua ?? 0) - maintenant());

  const invitation = (c, secret) => {
    const i = typeof secret === 'string' ? c.invitations[empreinteDuLien(secret)] : null;
    return i && i.jusqua > maintenant() ? i.personne : null;
  };
  const oublierInvitations = (c, personne) => {
    for (const [k, i] of Object.entries(c.invitations)) if (i.personne === personne || i.jusqua <= maintenant()) delete c.invitations[k];
  };

  return {
    attente,
    aUnMotDePasse: (personne) => Object.hasOwn(lire().motsDePasse, personne),
    /** Lien pour choisir un mot de passe, le premier ou un nouveau ; il remplace le lien précédent. L'ancien mot de passe vaut jusque-là. */
    inviter(personne) {
      const secret = randomBytes(32).toString('base64url');
      const jusqua = maintenant() + DUREE_INVITATION;
      changer((c) => { oublierInvitations(c, personne); c.invitations[empreinteDuLien(secret)] = { personne, jusqua }; });
      return { secret, jusqua: new Date(jusqua).toISOString() };
    },
    /** Fin du lien encore valable de cette personne, ou null. */
    lienValable(personne) { const i = Object.values(lire().invitations).find((x) => x.personne === personne && x.jusqua > maintenant()); return i ? new Date(i.jusqua).toISOString() : null; },
    /** Personne d'un lien encore valable, ou null. Ne le consomme pas : une messagerie ouvre parfois les liens d'avance. */
    invitee: (secret) => invitation(lire(), secret),
    /** Pose le mot de passe et consomme le lien ; rend la personne, ou null si le lien a servi entre-temps. */
    async accepter(secret, motDePasse) {
      if (!invitation(lire(), secret)) return null;
      const h = await hacher(motDePasse);
      return changer((c) => {
        const personne = invitation(c, secret);
        if (personne) { oublierInvitations(c, personne); c.motsDePasse[personne] = h; }
        return personne;
      });
    },
    /** Vrai si le mot de passe est celui de la personne ; même durée et même réponse pour une personne inconnue (null). */
    async verifier(identifiant, personne, motDePasse) {
      const cle = cleDe(identifiant);
      compterEssai(cle);
      const connu = personne ? lire().motsDePasse[personne] : null;
      const h = connu ?? LEURRE;
      const calcule = await empreinte(String(motDePasse).slice(0, 4 * LONGUEUR_MAX), Buffer.from(h.sel, 'base64'), h);
      const bon = timingSafeEqual(calcule, Buffer.from(h.empreinte, 'base64')) && Boolean(connu);
      if (bon) manques.delete(cle);
      return bon;
    },
    async changer(personne, motDePasse) {
      const h = await hacher(motDePasse);
      changer((c) => { oublierInvitations(c, personne); c.motsDePasse[personne] = h; });
    },
    /** Personne écartée, ou admise à nouveau : ni mot de passe ni lien d'avant. */
    retirer(personne) { changer((c) => { oublierInvitations(c, personne); delete c.motsDePasse[personne]; }); },
  };
}
